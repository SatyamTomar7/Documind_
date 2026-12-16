import { sql } from "drizzle-orm";
import { db } from "../db";
import { generateEmbedding } from "./embedding.services";

export const searchDocument = async (
  userId: number,
  documentId: number,
  query: string,
  candidateLimit: number = 10,
  maxDistance: number = 0.3999
)=> {
  const queryEmbedding = await generateEmbedding(query);

  const vector = `[${queryEmbedding.join(",")}]`;

  const results = await db.execute(sql`
    SELECT
      dc.id,
      dc.document_id,
      dc.chunk_index,
      dc.content,
      dc.embedding <=> ${vector}::vector AS distance
    FROM document_chunks AS dc
    INNER JOIN documents AS d
      ON d.id = dc.document_id
    WHERE dc.document_id = ${documentId}
      AND d.user_id = ${userId}
      AND dc.embedding <=> ${vector}::vector <= ${maxDistance}
    ORDER BY dc.embedding <=> ${vector}::vector
    LIMIT ${candidateLimit}
  `);

  return results.rows.map((row) => ({
    chunkId: Number(row.id),
    chunkIndex: Number(row.chunk_index),
    content: String(row.content),
    distance: Number(row.distance),
  }));
};