const mongoose = require('mongoose');

// Lightweight atomic counter collection for concurrency-safe sequential Student IDs
const studentIdCounterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true }, // e.g. 'TKR-2019' or 'TKD-2019'
    seq: { type: Number, default: 0 },
  },
  { collection: 'student_id_counters', versionKey: false }
);

const StudentIdCounter =
  mongoose.models.StudentIdCounter ||
  mongoose.model('StudentIdCounter', studentIdCounterSchema);

/**
 * Compute current Ethiopian calendar year (UTC+3 Addis Ababa timezone safe).
 * Enkutatash (Meskerem 1) falls on Sept 11, or Sept 12 in years preceding a Gregorian leap year.
 */
const getEthiopianYear = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Addis_Ababa',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const gYear = parseInt(parts.find((p) => p.type === 'year')?.value || String(date.getFullYear()), 10);
  const gMonth = parseInt(parts.find((p) => p.type === 'month')?.value || String(date.getMonth() + 1), 10);
  const gDay = parseInt(parts.find((p) => p.type === 'day')?.value || String(date.getDate()), 10);

  const enkutatashDay = (gYear + 1) % 4 === 0 ? 12 : 11;
  const isNewYear = gMonth > 9 || (gMonth === 9 && gDay >= enkutatashDay);
  return isNewYear ? gYear - 7 : gYear - 8;
};

/**
 * Find the highest numeric sequence currently used for a given prefix + Ethiopian year
 * across Student, Registration, and User collections.
 */
const findMaxExistingSequence = async (prefix, year) => {
  const exactYearRx = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  let maxSeq = 0;

  const extractMax = (docs) => {
    for (const d of docs) {
      if (!d?.studentId) continue;
      const m = String(d.studentId).trim().match(exactYearRx);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
      }
    }
  };

  const modelsToScan = ['Student', 'Registration', 'User']
    .map((name) => mongoose.models[name])
    .filter(Boolean);

  await Promise.all(
    modelsToScan.map(async (Model) => {
      try {
        const docs = await Model.find({ studentId: { $regex: `^${prefix}-${year}-` } })
          .select('studentId')
          .lean();
        extractMax(docs);
      } catch {}
    })
  );

  return maxSeq;
};

const isStudentIdTaken = async (candidate) => {
  const StudentModel = mongoose.models.Student;
  const RegistrationModel = mongoose.models.Registration;
  const [inStudent, inReg] = await Promise.all([
    StudentModel ? StudentModel.exists({ studentId: candidate }) : Promise.resolve(null),
    RegistrationModel ? RegistrationModel.exists({ studentId: candidate }) : Promise.resolve(null),
  ]);
  return Boolean(inStudent || inReg);
};

/**
 * Atomically generate the next permanent official Student ID:
 *  - Regular students  -> TKR-{EthiopianYear}-{0001}
 *  - Distance students -> TKD-{EthiopianYear}-{0001}
 *
 * Scoped per Ethiopian year (resets cleanly to 0001 on Meskerem 1),
 * concurrency-safe via MongoDB atomic $inc, and collision-verified against existing records.
 */
const generateOfficialStudentId = async (studentType = 'regular', options = {}) => {
  const isDistance = String(studentType || '').trim().toLowerCase() === 'distance';
  const prefix = isDistance ? 'TKD' : 'TKR';
  const year = options.ethiopianYear || getEthiopianYear(options.date || new Date());
  const counterKey = `${prefix}-${year}`;

  // Ensure the counter is seeded at least to the current max existing ID for this prefix + year
  const existingMax = await findMaxExistingSequence(prefix, year);
  await StudentIdCounter.updateOne(
    { _id: counterKey },
    { $max: { seq: existingMax } },
    { upsert: true }
  );

  // Atomically increment until an unused ID is obtained (guards against manually entered IDs)
  for (let attempt = 0; attempt < 50; attempt++) {
    const counterDoc = await StudentIdCounter.findOneAndUpdate(
      { _id: counterKey },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    const num = counterDoc.seq;
    const candidate = `${prefix}-${year}-${String(num).padStart(4, '0')}`;
    const taken = await isStudentIdTaken(candidate);
    if (!taken) {
      return candidate;
    }
  }

  throw new Error(`Could not allocate unique studentId for ${counterKey}`);
};

module.exports = {
  getEthiopianYear,
  generateOfficialStudentId,
  StudentIdCounter,
};
