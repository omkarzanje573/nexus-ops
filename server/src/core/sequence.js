import Counter from '../../models/Counter.js';

export async function nextNumber(organization, key, Model, initialValue) {
  let counter = await Counter.findOne({ organization, key });
  if (!counter) {
    const previous = await Model.findOne({ organization }).sort({ number: -1 }).select('number');
    try {
      counter = await Counter.create({ organization, key, value: Math.max(initialValue, previous?.number || initialValue) });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  const updated = await Counter.findOneAndUpdate({ organization, key }, { $inc: { value: 1 } }, { new: true });
  return updated.value;
}
