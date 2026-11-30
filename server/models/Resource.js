import mongoose from 'mongoose';

const resourceSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  type: { type: String, required: true, trim: true, maxlength: 80 },
  description: { type: String, trim: true, maxlength: 1500 },
  location: String,
  capacity: { type: Number, min: 1, default: 1 },
  status: { type: String, enum: ['available', 'unavailable', 'retired'], default: 'available' },
  requiresApproval: { type: Boolean, default: false },
  bookingLockToken: { type: String, select: false },
  bookingLockExpiresAt: { type: Date, select: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
resourceSchema.index({ organization: 1, name: 1 }, { unique: true });
export default mongoose.model('Resource', resourceSchema);
