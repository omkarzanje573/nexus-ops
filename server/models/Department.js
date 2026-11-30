import mongoose from 'mongoose';

const departmentSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  code: { type: String, trim: true, maxlength: 32 },
  manager: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
departmentSchema.index({ organization: 1, name: 1 }, { unique: true });
export default mongoose.model('Department', departmentSchema);
