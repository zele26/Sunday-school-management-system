// src/features/teacher/TeacherGrading.jsx
'use client';

import React from 'react';
import GradebookManagement from '../admin/GradebookManagement';

const TeacherGrading = () => {
  return <GradebookManagement portalRole="teacher" />;
};

export default TeacherGrading;
