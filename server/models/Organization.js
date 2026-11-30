import mongoose from 'mongoose';

const organizationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  slug: { type: String, required: true, lowercase: true, unique: true, trim: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  industry: { type: String, required: true },
  size: { type: String, default: '1-50' },
  country: { type: String, default: '' },
  timeZone: { type: String, default: 'UTC' },
  locale: { type: String, default: 'en' },
  currency: { type: String, default: 'USD' },
  onboardingComplete: { type: Boolean, default: false },
  modules: { type: [String], default: ['assets', 'incidents', 'maintenance', 'bookings', 'workforce', 'projects', 'workflows', 'analytics', 'audit'] },
  assetCategories: { type: [String], default: [] },
  incidentCategories: { type: [String], default: [] },
  configVersion: { type: Number, default: 1 },
}, { timestamps: true });

export default mongoose.model('Organization', organizationSchema);
