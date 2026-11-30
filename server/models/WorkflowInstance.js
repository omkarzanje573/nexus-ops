import mongoose from 'mongoose';

const workflowInstanceSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  workflow: { type: mongoose.Schema.Types.ObjectId, ref: 'Workflow', required: true },
  recordType: { type: String, required: true },
  recordId: { type: mongoose.Schema.Types.ObjectId, required: true },
  state: { type: String, required: true },
  history: [{ from: String, to: String, actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, at: { type: Date, default: Date.now }, note: String }],
}, { timestamps: true });
workflowInstanceSchema.index({ organization: 1, workflow: 1, recordId: 1 }, { unique: true });
export default mongoose.model('WorkflowInstance', workflowInstanceSchema);
