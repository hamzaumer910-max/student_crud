const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const fields = [
  'roll_no',
  'full_name',
  'father_name',
  'email',
  'phone',
  'gender',
  'dob',
  'department',
  'semester',
  'city'
];

function respond(res, status, payload) {
  return res.status(status).json(payload);
}

function validateStudent(body) {
  const limits = {
    roll_no: 30,
    full_name: 100,
    father_name: 100,
    email: 150,
    phone: 20,
    gender: 10,
    dob: 10,
    department: 100,
    semester: 2,
    city: 100
  };
  const student = {};

  for (const field of fields) {
    const value = body[field];
    if (typeof value !== 'string' || value.trim() === '' || value.trim().length > limits[field]) {
      return { error: 'One or more fields are empty or too long.' };
    }
    student[field] = value.trim();
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email)) {
    return { error: 'Enter a valid email address.' };
  }
  if (!['Male', 'Female', 'Other'].includes(student.gender)) {
    return { error: 'Select a valid gender.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(student.dob) ||
      Number.isNaN(Date.parse(student.dob)) ||
      new Date(student.dob).toISOString().slice(0, 10) !== student.dob) {
    return { error: 'Enter a valid date of birth.' };
  }

  const semester = Number(student.semester);
  if (!/^\d+$/.test(student.semester) || semester < 1 || semester > 12) {
    return { error: 'Semester must be between 1 and 12.' };
  }
  student.semester = semester;
  return { student };
}

module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    try {
      const { rows } = await pool.query(
        `SELECT student_id, roll_no, full_name, father_name, email, phone, gender, dob,
                department, semester, city
         FROM students
         ORDER BY student_id DESC`
      );
      return respond(res, 200, { success: true, data: rows });
    } catch (error) {
      console.error(error);
      return respond(res, 500, {
        success: false,
        message: 'A database error occurred. Check the server log.'
      });
    }
  }

  if (req.method === 'POST') {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { student, error } = validateStudent(body);
    if (error) {
      return respond(res, 422, { success: false, message: error });
    }

    const rawId = body.student_id;
    const studentId = rawId === undefined || rawId === '' ? 0 : Number(rawId);
    if (!Number.isSafeInteger(studentId) || studentId < 0) {
      return respond(res, 422, { success: false, message: 'Invalid student ID.' });
    }

    try {
      if (studentId > 0) {
        const values = fields.map((field) => student[field]);
        const assignments = fields.map((field, index) => `${field} = $${index + 1}`).join(', ');
        const result = await pool.query(
          `UPDATE students SET ${assignments} WHERE student_id = $${fields.length + 1}`,
          [...values, studentId]
        );
        if (result.rowCount === 0) {
          return respond(res, 404, { success: false, message: 'Student not found.' });
        }
        return respond(res, 200, { success: true, message: 'Student updated successfully.' });
      }

      const placeholders = fields.map((_, index) => `$${index + 1}`).join(', ');
      await pool.query(
        `INSERT INTO students (${fields.join(', ')}) VALUES (${placeholders})`,
        fields.map((field) => student[field])
      );
      return respond(res, 201, { success: true, message: 'Student added successfully.' });
    } catch (error) {
      if (error.code === '23505' && error.constraint === 'uq_students_roll_no') {
        return respond(res, 409, { success: false, message: 'That roll number is already in use.' });
      }
      console.error(error);
      return respond(res, 500, {
        success: false,
        message: 'A database error occurred. Check the server log.'
      });
    }
  }

  if (req.method === 'DELETE') {
    const rawId = req.query && req.query.id;
    const studentId = typeof rawId === 'string' ? Number(rawId) : NaN;
    if (!Number.isSafeInteger(studentId) || studentId < 1) {
      return respond(res, 422, { success: false, message: 'Invalid student ID.' });
    }

    try {
      const result = await pool.query('DELETE FROM students WHERE student_id = $1', [studentId]);
      if (result.rowCount === 0) {
        return respond(res, 404, { success: false, message: 'Student not found.' });
      }
      return respond(res, 200, { success: true, message: 'Student deleted successfully.' });
    } catch (error) {
      console.error(error);
      return respond(res, 500, {
        success: false,
        message: 'A database error occurred. Check the server log.'
      });
    }
  }

  res.setHeader('Allow', 'GET, POST, DELETE');
  return respond(res, 405, { success: false, message: 'Method not allowed.' });
};
