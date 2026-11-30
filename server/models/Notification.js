import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  entityType: String,
  entityId: mongoose.Schema.Types.ObjectId,
  readAt: Date,
}, { timestamps: true });
notificationSchema.index({ organization: 1, user: 1, readAt: 1, createdAt: -1 });
export default mongoose.model('Notification', notificationSchema);
