-- Reuse the durable personal object queue and existing trigger function.
-- Its columns (objectKey/userId/size) are shared by all three file models.
CREATE TRIGGER personal_ai_upload_object_delete
AFTER DELETE ON "AiConversationAttachment"
FOR EACH ROW EXECUTE FUNCTION enqueue_personal_task_object_delete();

CREATE TRIGGER personal_ai_generated_object_delete
AFTER DELETE ON "AiGeneratedDocument"
FOR EACH ROW EXECUTE FUNCTION enqueue_personal_task_object_delete();
