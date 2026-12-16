import { Request, Response } from "express";
import { ApiResponse } from "../utils/Apiresponse";
import { asyncHandler } from "../utils/AsyncHandler";
import {
  createDocument,
  getUserDocuments,
  getDocumentById,
  deleteDocument,
  getDocumentStatus,
} from "../services/document.services";
import { streamDocumentQuestion } from "../services/rag.services";
import {
  processDocument,
  retryDocument,
} from "../services/documentprocessing.services";
import {
  deleteUploadedFile,
  validateUploadedFileContent,
} from "../utils/file.utils";
import { logError } from "../utils/errorlog";

const isStreamTimeoutError = (error: unknown) => {
  if (!(error instanceof Error)) {
    return false;
  }

  const cause = error.cause;
  const causeMessage = cause instanceof Error ? cause.message : "";

  return (
    error.name === "AbortError" ||
    /deadline(?:[_\s-]+(?:expired|exceeded))?|timed out|timeout/i.test(
      `${error.message} ${causeMessage}`,
    )
  );
};

export const createDocumentController = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.file) {
      res
        .status(400)
        .json(
          new ApiResponse(400, "Document file is required")
        );
      return;
    }

    const isValidContent = await validateUploadedFileContent(
      req.file.filename,
      req.file.mimetype,
    );

    if (!isValidContent) {
      await deleteUploadedFile(req.file.filename);
      res
        .status(400)
        .json(new ApiResponse(400, "Uploaded file content is invalid"));
      return;
    }

    const document = await createDocument(
      req.user!.id,
      req.file
    );

    res
      .status(201)
      .json(
        new ApiResponse(
          201,
          "Document uploaded successfully",
          document
        )
      );
  }
);
export const getUserDocumentsController = asyncHandler(
  async (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    const result = await getUserDocuments(req.user!.id, page, limit);

    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          "Documents fetched successfully",
          result
        )
      );
  }
);
export const getDocumentByIdController = asyncHandler(
  async (req: Request, res: Response) => {
    const documentId = Number(req.params.id);

    if (Number.isNaN(documentId)) {
      res
        .status(400)
        .json(
          new ApiResponse(400, "Invalid document ID")
        );
      return;
    }

    const document = await getDocumentById(
      req.user!.id,
      documentId
    );

    if (!document) {
      res
        .status(404)
        .json(
          new ApiResponse(404, "Document not found")
        );
      return;
    }

    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          "Document fetched successfully",
          document
        )
      );
  }
);
export const deleteDocumentController = asyncHandler(
  async (req: Request, res: Response) => {
    const documentId = Number(req.params.id);

    if (Number.isNaN(documentId)) {
      res
        .status(400)
        .json(new ApiResponse(400, "Invalid document ID"));
      return;
    }

    const document = await deleteDocument(
      req.user!.id,
      documentId
    );

    if (!document) {
      res
        .status(404)
        .json(new ApiResponse(404, "Document not found"));
      return;
    }

    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          "Document deleted successfully",
          document
        )
      );
  }
);
export const processDocumentController = asyncHandler(
  async (req: Request, res: Response) => {
    const documentId = Number(req.params.id);

    if (Number.isNaN(documentId)) {
      res
        .status(400)
        .json(new ApiResponse(400, "Invalid document ID"));
      return;
    }

  const text = await processDocument(
  req.user!.id,
  documentId
);

    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          "Document processed successfully",
          { text }
        )
      );
  }
);
export const retryDocumentController = asyncHandler(
  async (req: Request, res: Response) => {
    const documentId = Number(req.params.id);

    if (Number.isNaN(documentId)) {
      res.status(400).json(new ApiResponse(400, "Invalid document ID"));
      return;
    }

    const text = await retryDocument(req.user!.id, documentId);

    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          "Document processing retry completed successfully",
          { text },
        ),
      );
  },
);
export const getDocumentStatusController = asyncHandler(
  async (req: Request, res: Response) => {
    const documentId = Number(req.params.id);

    if (Number.isNaN(documentId)) {
      res
        .status(400)
        .json(new ApiResponse(400, "Invalid document ID"));
      return;
    }

    const document = await getDocumentStatus(
      req.user!.id,
      documentId
    );

    if (!document) {
      res
        .status(404)
        .json(new ApiResponse(404, "Document not found"));
      return;
    }

    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          "Document status fetched successfully",
          document
        )
      );
  }
);
export const streamDocumentQuestionController = async (
  req: Request,
  res: Response
) => {
  const documentId = Number(req.params.id);
  const { question } = req.body;

  await getDocumentById(req.user!.id, documentId);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let disconnected = false;

  req.on("close", () => {
    disconnected = true;
  });

  try {
    const result = await streamDocumentQuestion(
      req.user!.id,
      documentId,
      question,
      (chunk) => {
        if (!disconnected) {
          res.write(
            `data: ${JSON.stringify({ chunk })}\n\n`
          );
        }
      }
    );

    if (!disconnected) {
      res.write(
        `data: ${JSON.stringify({
          type: "done",
          ...result,
        })}\n\n`
      );

      res.end();
    }
  } catch (error) {
    logError("SSE stream failed:", error);

    if (!disconnected) {
      const timedOut = isStreamTimeoutError(error);

      res.write(
        `data: ${JSON.stringify({
          type: "error",
          code: timedOut ? "STREAM_TIMEOUT" : "STREAM_FAILED",
          message: timedOut
            ? "The response stream timed out. Please try again."
            : "Streaming failed",
        })}\n\n`
      );

      res.end();
    }
  }
};
