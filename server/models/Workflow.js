import mongoose from 'mongoose';

const transitionSchema = new mongoose.Schema({ from: { type: String, required: true }, to: { type: String, required: true }, roles: [{ type: String }] }, { _id: false });
const workflowSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  module: { type: String, required: true, enum: ['incidents', 'maintenance', 'bookings', 'assets'] },
  states: [{ type: String, required: true }],
  transitions: { type: [transitionSchema], default: [] },
  active: { type: Boolean, default: false },
  version: { type: Number, default: 1 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
workflowSchema.index({ organization: 1, module: 1, active: 1 });
export default mongoose.model('Workflow', workflowSchema);
