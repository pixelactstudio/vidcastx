ALTER TYPE "public"."asset_type" ADD VALUE 'audio';--> statement-breakpoint
ALTER TYPE "public"."asset_type" ADD VALUE 'captions';--> statement-breakpoint
ALTER TYPE "public"."ai_job_type" ADD VALUE 'embed';--> statement-breakpoint
CREATE INDEX "embedding_hnsw_cosine_idx" ON "transcript_embedding" USING hnsw ("embedding" vector_cosine_ops);