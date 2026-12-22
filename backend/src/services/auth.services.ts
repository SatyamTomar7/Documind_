import { eq, lte } from "drizzle-orm";
import bcrypt from "bcrypt";

import { db } from "../db";
import { refreshTokens, users } from "../db/schema";
import { ApiError } from "../utils/Apierror";
import { generateAccessToken } from "../utils/jwt";
import {
  generateRefreshToken,
  hashRefreshToken,
} from "../utils/refreshtoken";
import { logError } from "../utils/errorlog";

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export const loginUser = async (
  email: string,
  password: string
) => {
  const user = await findUserByEmail(email);

  if (!user) {
    throw new ApiError(401, "Invalid email or password");
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw new ApiError(
      423,
      "Account temporarily locked. Please try again later."
    );
  }

  let isPasswordValid: boolean;
  try {
    isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  } catch (error) {
    logError("[auth] Login operation failed: password verification", error);
    throw error;
  }

  if (!isPasswordValid) {
    const failedLoginAttempts = user.failedLoginAttempts + 1;
    const lockedUntil =
      failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS
        ? new Date(Date.now() + LOCKOUT_DURATION_MS)
        : null;

    try {
      await db
        .update(users)
        .set({
          failedLoginAttempts,
          lockedUntil,
        })
        .where(eq(users.id, user.id));
    } catch (error) {
      logError(
        "[auth] Login operation failed: database query (record failed login)",
        error
      );
      throw error;
    }

    if (lockedUntil) {
      throw new ApiError(
        423,
        "Account temporarily locked. Please try again later."
      );
    }

    throw new ApiError(401, "Invalid email or password");
  }

  try {
    await db
      .update(users)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
      })
      .where(eq(users.id, user.id));
  } catch (error) {
    logError(
      "[auth] Login operation failed: database query (reset failed login count)",
      error
    );
    throw error;
  }

  const accessToken = generateAccessToken(user.id);

  const {
    token: refreshToken,
    tokenHash,
  } = generateRefreshToken();

  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  );

  try {
    await db.insert(refreshTokens).values({
      userId: user.id,
      tokenHash,
      expiresAt,
    });
  } catch (error) {
    logError(
      "[auth] Login operation failed: database query (store refresh token)",
      error
    );
    throw error;
  }

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
    accessToken,
    refreshToken,
  };
};

export const findUserByEmail = async (email: string) => {
  try {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email));
    return user;
  } catch (error) {
    logError(
      "[auth] Login operation failed: database query (find user by email)",
      error
    );
    throw error;
  }
};

export const refreshAccessToken = async (
  refreshToken: string
) => {
  await db
    .delete(refreshTokens)
    .where(lte(refreshTokens.expiresAt, new Date()));

  const tokenHash = hashRefreshToken(refreshToken);

  const [storedToken] = await db
    .select({
      id: refreshTokens.id,
      userId: refreshTokens.userId,
      expiresAt: refreshTokens.expiresAt,
      revokedAt: refreshTokens.revokedAt,
    })
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, tokenHash));

  if (!storedToken) {
    throw new ApiError(401, "Invalid refresh token");
  }

  if (
    storedToken.revokedAt ||
    storedToken.expiresAt.getTime() <= Date.now()
  ) {
    throw new ApiError(
      401,
      "Refresh token expired or revoked"
    );
  }

  const [user] = await db
    .select({
      id: users.id,
    })
    .from(users)
    .where(eq(users.id, storedToken.userId));

  if (!user) {
    throw new ApiError(401, "User not found");
  }

  const newAccessToken = generateAccessToken(user.id);

  const {
    token: newRefreshToken,
    tokenHash: newRefreshTokenHash,
  } = generateRefreshToken();

  const newExpiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  );

  await db.transaction(async (tx) => {
    await tx
      .update(refreshTokens)
      .set({
        revokedAt: new Date(),
        replacedByTokenHash: newRefreshTokenHash,
      })
      .where(eq(refreshTokens.id, storedToken.id));

    await tx.insert(refreshTokens).values({
      userId: user.id,
      tokenHash: newRefreshTokenHash,
      expiresAt: newExpiresAt,
    });
  });

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  };
};