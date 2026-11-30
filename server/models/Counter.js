import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
  key: { type: String, required: true },
  value: { type: Number, required: true },
}, { timestamps: true });
counterSchema.index({ organization: 1, key: 1 }, { unique: true });
export default mongoose.model('Counter', counterSchema);
