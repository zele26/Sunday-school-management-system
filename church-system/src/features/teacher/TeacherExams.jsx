'use client';

// src/features/teacher/TeacherExams.jsx
import React from 'react';
import ExamsManagement from '../admin/ExamsManagement';

const TeacherExams = () => {
  return <ExamsManagement portalRole="teacher" />;
};

export default TeacherExams;
