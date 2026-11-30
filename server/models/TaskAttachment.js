import mongoose from 'mongoose';

const taskAttachmentSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  task: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 180 },
  mimeType: { type: String, enum: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'], required: true },
  size: { type: Number, required: true, max: 1048576 },
  data: { type: Buffer, required: true, select: false },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
taskAttachmentSchema.index({ organization: 1, task: 1, createdAt: -1 });
export default mongoose.model('TaskAttachment', taskAttachmentSchema);
