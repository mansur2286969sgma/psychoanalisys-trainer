-- AlterTable: add unique constraint on Concept.name
ALTER TABLE "Concept" ADD CONSTRAINT "Concept_name_key" UNIQUE ("name");