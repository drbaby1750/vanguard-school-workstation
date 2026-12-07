import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import zlib from 'zlib';
import { putMedicalMediaObject } from '../src/lib/media-storage';
import { DEFAULT_ADMIN_PERMISSIONS, MODULE_CATALOG } from '../src/lib/governance-catalog';

function createSampleClinicPng(): Buffer {
  const width = 48;
  const height = 48;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      const inCross =
        (Math.abs(x - 24) <= 3 && y >= 10 && y <= 38) ||
        (Math.abs(y - 24) <= 3 && x >= 10 && x <= 38);
      raw[px] = inCross ? 255 : 13;
      raw[px + 1] = inCross ? 255 : 48;
      raw[px + 2] = inCross ? 255 : 145;
      raw[px + 3] = 255;
    }
  }

  function crc32(buf: Buffer): number {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function chunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting The Vanguard School Work Station database seed...');

  // 0. Clean existing rows in reverse FK order so seed is repeatable
  await prisma.auditLog.deleteMany();
  await prisma.schoolModuleAccess.deleteMany();
  await prisma.parentRegistrationRequest.deleteMany();
  await prisma.parentInvite.deleteMany();
  await prisma.conductReportRemark.deleteMany();
  await prisma.conductReport.deleteMany();
  await prisma.medicalReportRemark.deleteMany();
  await prisma.medicalReportAttachment.deleteMany();
  await prisma.medicalReport.deleteMany();
  await prisma.questionBankComment.deleteMany();
  await prisma.examQuestion.deleteMany();
  await prisma.examQuestionBank.deleteMany();
  await prisma.assignmentSubmission.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.teachingNote.deleteMany();
  await prisma.timetablePeriod.deleteMany();
  await prisma.behaviorLog.deleteMany();
  await prisma.directMessage.deleteMany();
  await prisma.announcement.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.feeInvoice.deleteMany();
  await prisma.result.deleteMany();
  await prisma.attendance.deleteMany();
  await prisma.exeat.deleteMany();
  await prisma.hostelAssignment.deleteMany();
  await prisma.studentGuardian.deleteMany();
  await prisma.student.deleteMany();
  await prisma.guardian.deleteMany();
  await prisma.classArmSubject.deleteMany();
  await prisma.subject.deleteMany();
  await prisma.classArm.deleteMany();
  await prisma.staff.deleteMany();
  await prisma.department.deleteMany();
  await prisma.hostelHouse.deleteMany();
  await prisma.term.deleteMany();
  await prisma.academicSession.deleteMany();

  // 1. Password Hashes
  const passwordHash = await bcrypt.hash('password123', 10);

  // 2. School
  const school = await prisma.school.upsert({
    where: { id: 'pearl-ville-sec-1' },
    update: {
      name: 'The Vanguard School Work Station',
      code: 'VSW',
      address: '15 Vanguard Drive, Avu, Owerri / Lagos, Nigeria',
    },
    create: {
      id: 'pearl-ville-sec-1',
      name: 'The Vanguard School Work Station',
      code: 'VSW',
      address: '15 Vanguard Drive, Avu, Owerri / Lagos, Nigeria',
    },
  });

  console.log(`✅ Created School: ${school.name}`);

  // 3. Academic Session & Terms
  const session = await prisma.academicSession.create({
    data: {
      schoolId: school.id,
      label: '2025/2026 Academic Session',
      terms: {
        create: [
          {
            label: 'First Term',
            startDate: new Date('2025-09-08'),
            endDate: new Date('2025-12-15'),
          },
          {
            label: 'Second Term',
            startDate: new Date('2026-01-10'),
            endDate: new Date('2026-04-10'),
          },
          {
            label: 'Third Term',
            startDate: new Date('2026-04-28'),
            endDate: new Date('2026-07-20'),
          },
        ],
      },
    },
    include: { terms: true },
  });

  const firstTerm = session.terms[0];
  console.log(`✅ Created Academic Session: ${session.label} with ${session.terms.length} terms`);

  // 4. Hostel Houses
  const emeraldHouse = await prisma.hostelHouse.create({
    data: {
      schoolId: school.id,
      name: 'Emerald House (Boys Boarding)',
    },
  });

  const rubyHouse = await prisma.hostelHouse.create({
    data: {
      schoolId: school.id,
      name: 'Ruby House (Girls Boarding)',
    },
  });

  console.log(`✅ Created Hostel Houses: ${emeraldHouse.name}, ${rubyHouse.name}`);

  // 5. Departments & Staff Accounts
  const deptAdmin = await prisma.department.create({
    data: {
      schoolId: school.id,
      name: 'Administration & Bursary',
      code: 'ADM',
      category: 'ADMINISTRATION',
    },
  });
  const deptSciences = await prisma.department.create({
    data: {
      schoolId: school.id,
      name: 'Sciences & Mathematics',
      code: 'SCI',
      category: 'ACADEMIC',
    },
  });
  const deptHumanities = await prisma.department.create({
    data: {
      schoolId: school.id,
      name: 'Humanities & Languages',
      code: 'HUM',
      category: 'ACADEMIC',
    },
  });
  const deptWelfare = await prisma.department.create({
    data: {
      schoolId: school.id,
      name: 'Boarding & Student Welfare',
      code: 'BRD',
      category: 'NON_TEACHING',
    },
  });
  const deptClinic = await prisma.department.create({
    data: {
      schoolId: school.id,
      name: 'Clinic & Health Services',
      code: 'CLN',
      category: 'NON_TEACHING',
    },
  });

  const superAdminStaff = await prisma.staff.upsert({
    where: { email: 'superadmin@pearlville.edu.ng' },
    update: {},
    create: {
      schoolId: school.id,
      name: 'Chief Dr. (Mrs.) Ngozi Okonkwo',
      email: 'superadmin@pearlville.edu.ng',
      passwordHash,
      role: 'ADMIN',
      isSuperAdmin: true,
      staffType: 'ADMINISTRATION',
      jobTitle: 'Proprietor & School Super Admin',
      departmentId: deptAdmin.id,
      delegatedPermissions: JSON.stringify(DEFAULT_ADMIN_PERMISSIONS),
      active: true,
    },
  });

  const adminStaff = await prisma.staff.upsert({
    where: { email: 'admin@pearlville.edu.ng' },
    update: {},
    create: {
      schoolId: school.id,
      name: 'Dr. Obinna Okafor',
      email: 'admin@pearlville.edu.ng',
      passwordHash,
      role: 'ADMIN',
      isSuperAdmin: false,
      staffType: 'ADMINISTRATION',
      jobTitle: 'Vice Principal (Administration)',
      departmentId: deptAdmin.id,
      delegatedPermissions: JSON.stringify(DEFAULT_ADMIN_PERMISSIONS),
      active: true,
    },
  });

  const teacherStaff = await prisma.staff.upsert({
    where: { email: 'teacher@pearlville.edu.ng' },
    update: {},
    create: {
      schoolId: school.id,
      name: 'Mrs. Funke Adebayo',
      email: 'teacher@pearlville.edu.ng',
      passwordHash,
      role: 'TEACHER',
      isSuperAdmin: false,
      staffType: 'TEACHING',
      jobTitle: 'HOD Sciences & Mathematics',
      departmentId: deptSciences.id,
      active: true,
    },
  });

  const boardingStaff = await prisma.staff.upsert({
    where: { email: 'boarding@pearlville.edu.ng' },
    update: {},
    create: {
      schoolId: school.id,
      name: 'Mr. Emmanuel Chukwu',
      email: 'boarding@pearlville.edu.ng',
      passwordHash,
      role: 'BOARDING_STAFF',
      isSuperAdmin: false,
      staffType: 'NON_TEACHING',
      jobTitle: 'Senior Hostel Warden',
      departmentId: deptWelfare.id,
      active: true,
      hostelHouseId: emeraldHouse.id,
    },
  });

  const nurseStaff = await prisma.staff.upsert({
    where: { email: 'nurse@pearlville.edu.ng' },
    update: {},
    create: {
      schoolId: school.id,
      name: 'Nurse Ngozi Eze',
      email: 'nurse@pearlville.edu.ng',
      passwordHash,
      role: 'MEDICAL_STAFF',
      isSuperAdmin: false,
      staffType: 'NON_TEACHING',
      jobTitle: 'Lead School Nurse',
      departmentId: deptClinic.id,
      active: true,
    },
  });

  // Assign Heads of Department
  await Promise.all([
    prisma.department.update({ where: { id: deptAdmin.id }, data: { headStaffId: superAdminStaff.id } }),
    prisma.department.update({ where: { id: deptSciences.id }, data: { headStaffId: teacherStaff.id } }),
    prisma.department.update({ where: { id: deptWelfare.id }, data: { headStaffId: boardingStaff.id } }),
    prisma.department.update({ where: { id: deptClinic.id }, data: { headStaffId: nurseStaff.id } }),
  ]);

  // Seed default school-wide module access governance records
  await prisma.schoolModuleAccess.createMany({
    data: MODULE_CATALOG.map((m) => ({
      schoolId: school.id,
      moduleKey: m.key,
      label: m.label,
      enabled: true,
      allowedRoles: JSON.stringify(m.defaultAllowedRoles),
      updatedById: superAdminStaff.id,
    })),
    skipDuplicates: true,
  });

  console.log('✅ Created Departments, Designated Super Admin, Staff accounts & Module Access');

  // 6. Class Arms
  const jss1A = await prisma.classArm.create({
    data: {
      schoolId: school.id,
      label: 'JSS 1A',
      formTeacherId: teacherStaff.id,
      departmentId: deptHumanities.id,
    },
  });

  const ss2Sci = await prisma.classArm.create({
    data: {
      schoolId: school.id,
      label: 'SS 2 Science',
      formTeacherId: teacherStaff.id,
      departmentId: deptSciences.id,
    },
  });

  console.log(`✅ Created Class Arms: ${jss1A.label}, ${ss2Sci.label}`);

  // 7. Subjects & Assignments
  const mathSubject = await prisma.subject.create({
    data: { schoolId: school.id, name: 'Mathematics', code: 'MTH', departmentId: deptSciences.id },
  });
  await prisma.subject.create({
    data: { schoolId: school.id, name: 'English Language', code: 'ENG', departmentId: deptHumanities.id },
  });
  const phySubject = await prisma.subject.create({
    data: { schoolId: school.id, name: 'Physics', code: 'PHY', departmentId: deptSciences.id },
  });

  const jss1AMath = await prisma.classArmSubject.create({
    data: {
      classArmId: jss1A.id,
      subjectId: mathSubject.id,
      teacherId: teacherStaff.id,
    },
  });

  const ss2SciPhy = await prisma.classArmSubject.create({
    data: {
      classArmId: ss2Sci.id,
      subjectId: phySubject.id,
      teacherId: teacherStaff.id,
    },
  });

  console.log('✅ Created Subjects & Teacher Subject Assignments');

  // 8. Guardians & Parent Accounts
  const guardianParent = await prisma.guardian.upsert({
    where: { email: 'parent@pearlville.edu.ng' },
    update: {},
    create: {
      name: 'Chief Babatunde Balogun',
      email: 'parent@pearlville.edu.ng',
      phone: '+234 803 123 4567',
      passwordHash,
    },
  });

  console.log(`✅ Created Guardian account: ${guardianParent.name}`);

  // 9. Students
  const student1 = await prisma.student.create({
    data: {
      schoolId: school.id,
      firstName: 'Chinedu',
      lastName: 'Balogun',
      regNumber: 'VSW/2025/001',
      dateOfBirth: new Date('2012-05-14'),
      isBoarder: true,
      classArmId: jss1A.id,
      medicalNotes: 'Severe peanut allergy. Epipen stored with house master.',
      guardians: {
        create: {
          guardianId: guardianParent.id,
        },
      },
      hostelAssignment: {
        create: {
          houseId: emeraldHouse.id,
          roomLabel: 'Room 104',
          bedLabel: 'Bed B2',
        },
      },
    },
  });

  const student2 = await prisma.student.create({
    data: {
      schoolId: school.id,
      firstName: 'Amina',
      lastName: 'Balogun',
      regNumber: 'VSW/2025/002',
      dateOfBirth: new Date('2009-08-22'),
      isBoarder: true,
      classArmId: ss2Sci.id,
      medicalNotes: 'Mild asthma during harmattan season.',
      guardians: {
        create: {
          guardianId: guardianParent.id,
        },
      },
      hostelAssignment: {
        create: {
          houseId: rubyHouse.id,
          roomLabel: 'Room 201',
          bedLabel: 'Bed A1',
        },
      },
    },
  });

  const student3 = await prisma.student.create({
    data: {
      schoolId: school.id,
      firstName: 'Emeka',
      lastName: 'Nwosu',
      regNumber: 'VSW/2025/003',
      dateOfBirth: new Date('2012-11-03'),
      isBoarder: false, // Day student
      classArmId: jss1A.id,
    },
  });

  console.log(`✅ Created 3 Students (${student1.firstName}, ${student2.firstName}, ${student3.firstName})`);

  // 10. Exeats (Boarding Leave Records)
  // Overdue exeat alert example
  await prisma.exeat.create({
    data: {
      studentId: student1.id,
      requestedBy: 'Chief Babatunde Balogun (Father)',
      approvingStaffId: boardingStaff.id,
      departedAt: new Date('2025-09-15T09:00:00Z'),
      expectedReturnAt: new Date('2025-09-17T17:00:00Z'), // Passed date (Overdue!)
      returnedAt: null,
    },
  });

  // Approved returned exeat
  await prisma.exeat.create({
    data: {
      studentId: student2.id,
      requestedBy: 'Chief Babatunde Balogun (Father)',
      approvingStaffId: boardingStaff.id,
      departedAt: new Date('2025-09-01T10:00:00Z'),
      expectedReturnAt: new Date('2025-09-03T18:00:00Z'),
      returnedAt: new Date('2025-09-03T16:30:00Z'),
    },
  });

  console.log('✅ Created Exeat records (including Overdue Alert record)');

  // 11. Attendance Records (including offline entry flag)
  await prisma.attendance.createMany({
    data: [
      {
        studentId: student1.id,
        classArmSubjectId: jss1AMath.id,
        date: new Date('2025-09-18T08:30:00Z'),
        status: 'PRESENT',
        recordedOffline: false,
      },
      {
        studentId: student1.id,
        classArmSubjectId: jss1AMath.id,
        date: new Date('2025-09-19T08:30:00Z'),
        status: 'PRESENT',
        recordedOffline: true, // FR9 offline recorded flag test
      },
      {
        studentId: student3.id,
        classArmSubjectId: jss1AMath.id,
        date: new Date('2025-09-19T08:30:00Z'),
        status: 'ABSENT',
        recordedOffline: true,
      },
    ],
  });

  console.log('✅ Created Attendance records with offline-recorded sync flags');

  // 12. Fee Invoices & Payments (amounts in kobo)
  await prisma.feeInvoice.create({
    data: {
      studentId: student1.id,
      termId: firstTerm.id,
      amountDue: 45000000, // 450,000 NGN in kobo
      payments: {
        create: [
          {
            amountPaid: 30000000, // 300,000 NGN paid
            method: 'Bank Transfer',
            reference: 'GTB/TRX/98712365',
            recordedAt: new Date('2025-09-05'),
          },
        ],
      },
    },
  });

  await prisma.feeInvoice.create({
    data: {
      studentId: student3.id,
      termId: firstTerm.id,
      amountDue: 22000000, // 220,000 NGN in kobo
      payments: {
        create: [
          {
            amountPaid: 22000000, // Fully paid
            method: 'Bank Transfer',
            reference: 'UBA/TRX/44120987',
            recordedAt: new Date('2025-09-07'),
          },
        ],
      },
    },
  });

  console.log('✅ Created Fee Invoices & Payment reconciliation logs');

  // 13. Academic Results & Snapshot
  await prisma.result.create({
    data: {
      studentId: student1.id,
      classArmSubjectId: jss1AMath.id,
      termId: firstTerm.id,
      continuousScore: 28.5, // out of 30
      examScore: 59.0, // out of 70
      publishedAt: new Date('2025-12-16'),
      snapshotJson: JSON.stringify({
        subjectName: 'Mathematics',
        continuousAssessment: 28.5,
        examScore: 59.0,
        totalScore: 87.5,
        grade: 'A',
        teacherComment: 'Outstanding analytical skills shown throughout the term.',
      }),
    },
  });

  console.log('✅ Created Academic Results & Report Card Snapshots');

  // 14. Announcements
  await prisma.announcement.createMany({
    data: [
      {
        schoolId: school.id,
        title: 'Welcome to the 2025/2026 Academic Year',
        body: 'We warmly welcome all new and returning boarders and day students to The Vanguard School Work Station. Mid-term break dates will be announced shortly.',
        classArmId: null, // School-wide
      },
      {
        schoolId: school.id,
        title: 'Hostel Roll Call Schedule Update',
        body: 'Evening hostel roll call for Emerald House will strictly take place at 7:30 PM prompt before evening prep.',
        classArmId: jss1A.id,
      },
    ],
  });

  console.log('✅ Created School-wide and Class-scoped Announcements');

  // 15. Teaching Notes & Exam Question Banks
  const demoNote = await prisma.teachingNote.create({
    data: {
      title: 'Week 4: Introduction to Quadratic Equations & Factoring',
      topic: 'Quadratic Equations',
      content: `A quadratic equation is a second-order polynomial equation in a single variable x with a form ax² + bx + c = 0, where a ≠ 0. The fundamental theorem of algebra guarantees that quadratic equations have two roots, which may be real or complex. Factoring quadratic equations involves expressing the expression as a product of two linear binomials. The quadratic formula x = (-b ± √(b² - 4ac)) / (2a) provides direct solution for all coefficients. Key applications include projectile motion, revenue optimization, and architectural parabolas.`,
      termId: firstTerm.id,
      classArmSubjectId: jss1AMath.id,
      teacherId: teacherStaff.id,
      status: 'PUBLISHED',
    },
  });

  await prisma.examQuestionBank.create({
    data: {
      title: 'JSS 1A Mathematics Mid-Term Examination Paper',
      description: 'Compiled examination paper generated from Week 4 Quadratic Equations teaching notes.',
      termId: firstTerm.id,
      classArmSubjectId: jss1AMath.id,
      createdById: teacherStaff.id,
      status: 'PENDING_REVIEW',
      totalMarks: 50,
      durationMinutes: 60,
      questions: {
        create: [
          {
            type: 'MCQ',
            questionText: 'Which of the following represents the standard form of a quadratic equation?',
            optionsJson: JSON.stringify(['ax + b = 0', 'ax² + bx + c = 0', 'ax³ + bx² + c = 0', 'a/x + b = 0']),
            correctAnswer: 'ax² + bx + c = 0',
            explanation: 'Standard form requires a degree of 2 with coefficient a ≠ 0.',
            marks: 2,
            order: 1,
            lessonNoteId: demoNote.id,
          },
          {
            type: 'MCQ',
            questionText: 'Complete the statement: "The quadratic formula calculates roots using x = __________"',
            optionsJson: JSON.stringify(['(-b ± √(b² - 4ac)) / (2a)', '(-b ± √(b² + 4ac)) / a', '(b ± √(b² - 4ac)) / 2a', '(-a ± √(a² - 4bc)) / 2b']),
            correctAnswer: '(-b ± √(b² - 4ac)) / (2a)',
            explanation: 'Standard quadratic formula definition.',
            marks: 2,
            order: 2,
            lessonNoteId: demoNote.id,
          },
          {
            type: 'SHORT_ANSWER',
            questionText: 'State the condition required for the coefficient "a" in the quadratic expression ax² + bx + c.',
            correctAnswer: 'The coefficient a must not be equal to zero (a ≠ 0).',
            explanation: 'If a = 0, the equation reduces to a linear equation bx + c = 0.',
            marks: 6,
            order: 3,
            lessonNoteId: demoNote.id,
          },
          {
            type: 'ESSAY',
            questionText: 'Detail the process of solving x² - 5x + 6 = 0 using factoring. Show all working steps.',
            correctAnswer: 'Find factors of 6 that sum to -5: (-2 and -3). (x - 2)(x - 3) = 0. Roots x = 2 and x = 3.',
            explanation: 'Full marks awarded for showing factor pair identification and linear binomial solutions.',
            marks: 10,
            order: 4,
            lessonNoteId: demoNote.id,
          },
        ],
      },
      comments: {
        create: [
          {
            authorId: teacherStaff.id,
            authorName: teacherStaff.name,
            authorRole: 'TEACHER',
            message: 'Dr. Obinna, I have compiled and submitted this 50-mark question paper based on Week 4 quadratic equations notes. Please review for approval.',
          },
          {
            authorId: adminStaff.id,
            authorName: adminStaff.name,
            authorRole: 'ADMIN',
            message: 'Looks great Mrs. Adebayo! Please verify if Question 4 marking guide allocates points for intermediate factor selection steps.',
          },
        ],
      },
    },
  });

  console.log('✅ Created Teaching Notes & Exam Question Banks with Admin-Teacher Liaison Thread');

  // 16. Assignments, Submissions, Behavior Logs, Timetable & Direct Messages
  const demoAssignment = await prisma.assignment.create({
    data: {
      title: 'Quadratic Equations Factoring Drill',
      description: 'Solve 10 quadratic equations by factoring and verify roots using the quadratic formula.',
      termId: firstTerm.id,
      classArmSubjectId: jss1AMath.id,
      lessonNoteId: demoNote.id,
      teacherId: teacherStaff.id,
      dueDate: new Date('2025-10-15T16:00:00Z'),
      totalPoints: 20,
      submissions: {
        create: {
          studentId: student1.id,
          submissionText: 'Completed all 10 quadratic factoring problems with full working steps.',
          grade: 19,
          feedback: 'Excellent methodical working!',
          gradedAt: new Date('2025-10-16T10:00:00Z'),
          gradedById: teacherStaff.id,
        },
      },
    },
  });

  await prisma.behaviorLog.createMany({
    data: [
      {
        studentId: student1.id,
        recordedById: teacherStaff.id,
        type: 'MERIT',
        category: 'Academic Distinction',
        title: 'Top Score in JSS 1A Mathematics Quiz',
        description: 'Assisted classmates during group problem-solving session.',
        points: 10,
      },
      {
        studentId: student2.id,
        recordedById: adminStaff.id,
        type: 'MERIT',
        category: 'Leadership',
        title: 'Laboratory Safety Prefect Commendation',
        description: 'Organized Physics apparatus cleanly after practicals.',
        points: 10,
      },
    ],
  });

  await prisma.timetablePeriod.createMany({
    data: [
      {
        classArmSubjectId: jss1AMath.id,
        dayOfWeek: 'MONDAY',
        periodNumber: 1,
        startTime: '08:00',
        endTime: '08:45',
        room: 'Block A - Room 1',
      },
      {
        classArmSubjectId: ss2SciPhy.id,
        dayOfWeek: 'TUESDAY',
        periodNumber: 3,
        startTime: '09:30',
        endTime: '10:15',
        room: 'Senior Physics Lab',
      },
    ],
  });

  await prisma.directMessage.create({
    data: {
      senderId: guardianParent.id,
      senderName: guardianParent.name,
      senderRole: 'PARENT',
      recipientId: adminStaff.id,
      recipientName: adminStaff.name,
      recipientRole: 'ADMIN',
      studentId: student1.id,
      subject: 'Balance Transfer Confirmation for Chinedu Balogun',
      body: 'Good day Dr. Obinna, kindly note that the remaining term fee balance will be remitted via bank transfer this Friday.',
      read: false,
    },
  });

  console.log(`✅ Created Assignment (${demoAssignment.title}), Behavior Logs, Timetable & Direct Messages`);

  // 17. Medical Reports (Published + Pending Approval + Protected Media + Remarks)
  const medReport1 = await prisma.medicalReport.create({
    data: {
      schoolId: school.id,
      studentId: student1.id,
      sessionId: session.id,
      termId: firstTerm.id,
      occurredAt: new Date('2025-09-22T11:15:00Z'),
      polarity: 'NEGATIVE',
      occurrenceType: 'Illness',
      title: 'Mild Fever & Fatigue in Morning Class',
      description:
        'Chinedu reported feeling warm and fatigued after morning assembly and was escorted to the school clinic for assessment.',
      symptoms: 'Temperature 37.9°C, mild frontal headache, good hydration.',
      actionTaken:
        'Vital signs checked, tepid sponging administered, rested in clinic observation room for 2 hours.',
      medicationAdministered: 'Paracetamol 500mg oral dose with water',
      outcome: 'Temperature normalized to 36.8°C; resumed light afternoon class.',
      reporterName: nurseStaff.name,
      reporterDesignation: 'School Nurse',
      internalNotes:
        'INTERNAL ONLY: Verified Epipen readiness in house sick-bay cabinet during check.',
      status: 'PUBLISHED',
      submittedById: nurseStaff.id,
      approvedById: adminStaff.id,
      approvedAt: new Date('2025-09-22T12:00:00Z'),
      publishedAt: new Date('2025-09-22T12:00:00Z'),
      remarks: {
        create: [
          {
            guardianId: guardianParent.id,
            authorName: guardianParent.name,
            authorRole: 'PARENT',
            body: 'Thank you for the prompt care. Please monitor his temperature again this evening in the hostel.',
          },
          {
            staffId: nurseStaff.id,
            authorName: nurseStaff.name,
            authorRole: 'MEDICAL_STAFF',
            body: 'Evening vitals re-checked at 6:00 PM: temperature 36.6°C and eating well.',
          },
        ],
      },
    },
  });

  const samplePng = createSampleClinicPng();
  const sampleStorageKey = `medical/${school.id}/${student1.id}/${medReport1.id}/clinic-badge.png`;
  await putMedicalMediaObject(sampleStorageKey, samplePng, 'image/png');
  await prisma.medicalReportAttachment.create({
    data: {
      reportId: medReport1.id,
      uploadedById: nurseStaff.id,
      storageKey: sampleStorageKey,
      originalName: 'temperature-chart-note.png',
      mimeType: 'image/png',
      sizeBytes: samplePng.length,
      caption: 'Clinic observation summary graphic',
    },
  });

  await prisma.medicalReport.create({
    data: {
      schoolId: school.id,
      studentId: student1.id,
      sessionId: session.id,
      termId: firstTerm.id,
      occurredAt: new Date('2025-10-14T15:30:00Z'),
      polarity: 'NEGATIVE',
      occurrenceType: 'Injury',
      title: 'Minor Left Knee Abrasion During Football',
      description:
        'Superficial knee scrape sustained on the football pitch during afternoon games.',
      symptoms: 'Shallow skin abrasion on left patella; no swelling or joint pain.',
      actionTaken:
        'Cleaned thoroughly with antiseptic solution and applied sterile dressing.',
      medicationAdministered: 'Topical antiseptic ointment only',
      outcome: 'Comfortably ambulatory; returned to Emerald House.',
      reporterName: nurseStaff.name,
      reporterDesignation: 'School Nurse',
      status: 'PUBLISHED',
      submittedById: nurseStaff.id,
      approvedById: adminStaff.id,
      approvedAt: new Date('2025-10-14T16:00:00Z'),
      publishedAt: new Date('2025-10-14T16:00:00Z'),
    },
  });

  await prisma.medicalReport.create({
    data: {
      schoolId: school.id,
      studentId: student1.id,
      sessionId: session.id,
      termId: firstTerm.id,
      occurredAt: new Date('2025-11-04T09:15:00Z'),
      polarity: 'POSITIVE',
      occurrenceType: 'Positive Health Observation',
      title: 'Mid-Term Routine Wellness & Hydration Clearance',
      description:
        'Routine mid-term wellness screening conducted for JSS 1A boarders.',
      symptoms: 'Healthy appetite, clear chest, optimal hydration.',
      actionTaken: 'Updated term wellness log; no clinical intervention required.',
      medicationAdministered: null,
      outcome: 'Cleared in excellent health.',
      reporterName: nurseStaff.name,
      reporterDesignation: 'School Nurse',
      status: 'PUBLISHED',
      submittedById: nurseStaff.id,
      approvedById: adminStaff.id,
      approvedAt: new Date('2025-11-04T10:00:00Z'),
      publishedAt: new Date('2025-11-04T10:00:00Z'),
    },
  });

  await prisma.medicalReport.create({
    data: {
      schoolId: school.id,
      studentId: student2.id,
      sessionId: session.id,
      termId: firstTerm.id,
      occurredAt: new Date('2025-11-18T10:20:00Z'),
      polarity: 'NEGATIVE',
      occurrenceType: 'Allergy Reaction',
      title: 'Mild Harmattan Dust Cough Check',
      description: 'Visited clinic after morning classes due to dry throat from dust.',
      symptoms: 'Mild dry cough; peak flow normal, no wheezing.',
      actionTaken: 'Observed for 30 minutes, given warm water and inhaler check.',
      medicationAdministered: 'None required',
      outcome: 'Stable and comfortable; awaiting Admin review before publishing.',
      reporterName: nurseStaff.name,
      reporterDesignation: 'School Nurse',
      internalNotes: 'Pending review queue demo item for Administrator approval.',
      status: 'PENDING_APPROVAL',
      submittedById: nurseStaff.id,
    },
  });

  // 18. Conduct & Consolidated Behaviour Reports
  await prisma.conductReport.create({
    data: {
      schoolId: school.id,
      studentId: student1.id,
      sessionId: session.id,
      termId: firstTerm.id,
      reportDate: new Date('2025-10-20'),
      reportingPeriod: 'First Term Mid-Term Check-in',
      reportScope: 'CONTINUOUS',
      generalConduct: 'Exemplary',
      classroomBehaviour: 'Attentive, punctual, and eager to assist peers during Mathematics drills.',
      peerRelationships: 'Respectful and supportive teammate in class and Emerald House.',
      staffRelationships: 'Polite, responsive to guidance, and dependable.',
      disciplineAndRules: 'Consistent adherence to uniform, prep, and hostel curfews.',
      schoolParticipation: 'Active member of Mathematics Club and Junior Football team.',
      positiveObservations: 'Regularly volunteers to organize group problem-solving exercises.',
      areasForImprovement: 'Keep balancing evening sports recovery with prep assignments.',
      teacherRecommendations: 'Encourage leadership role as assistant class captain.',
      internalNotes: 'INTERNAL: Form teacher mid-term moderation passed.',
      status: 'PUBLISHED',
      authorId: teacherStaff.id,
      approvedById: adminStaff.id,
      publishedAt: new Date('2025-10-21'),
    },
  });

  await prisma.conductReport.create({
    data: {
      schoolId: school.id,
      studentId: student1.id,
      sessionId: session.id,
      termId: null,
      reportDate: new Date('2025-12-16'),
      reportingPeriod: '2025/2026 Academic Session Consolidated Overview',
      reportScope: 'SESSION_CONSOLIDATED',
      generalConduct: 'Excellent',
      classroomBehaviour: 'Maintained high classroom engagement and consistent punctuality.',
      peerRelationships: 'Demonstrates strong camaraderie and conflict-free teamwork.',
      staffRelationships: 'Courteous and proactive in seeking academic feedback.',
      disciplineAndRules: 'Zero disciplinary infractions recorded across the session.',
      schoolParticipation: 'Consistent participation in athletics, Mathematics club, and house duties.',
      positiveObservations: 'Earned Mathematics quiz merit commendation and sustained exemplary conduct.',
      areasForImprovement: 'Maintain structured evening study checklist during exam weeks.',
      teacherRecommendations: 'Recommended for JSS 2 Peer Mentoring program.',
      endOfSessionRemarks:
        'Chinedu has shown steady maturity, strong discipline, and positive leadership across classrooms and boarding life this session.',
      status: 'PUBLISHED',
      authorId: teacherStaff.id,
      approvedById: adminStaff.id,
      publishedAt: new Date('2025-12-16'),
      remarks: {
        create: [
          {
            guardianId: guardianParent.id,
            authorName: guardianParent.name,
            authorRole: 'PARENT',
            body: 'We are pleased with Chinedu’s growth this term and will reinforce the evening study routine over the break.',
          },
        ],
      },
    },
  });

  console.log('✅ Created Medical Reports (3 published + 1 pending + media + remarks) and Conduct Reports');

  // 19. Sample Initial Governance & Operational Audit Logs
  await prisma.auditLog.createMany({
    data: [
      {
        schoolId: school.id,
        actorId: superAdminStaff.id,
        actorName: superAdminStaff.name,
        actorRole: 'ADMIN',
        action: 'MODULE_ACCESS_UPDATE',
        targetType: 'SchoolModuleAccess',
        targetId: 'ALL',
        summary: 'Initialized 10 school modules under Super Admin governance policy',
      },
      {
        schoolId: school.id,
        actorId: superAdminStaff.id,
        actorName: superAdminStaff.name,
        actorRole: 'ADMIN',
        action: 'PERMISSIONS_UPDATE',
        targetType: 'Staff',
        targetId: adminStaff.id,
        summary: `Delegated operational permissions to Vice Principal ${adminStaff.name}`,
      },
      {
        schoolId: school.id,
        actorId: adminStaff.id,
        actorName: adminStaff.name,
        actorRole: 'ADMIN',
        action: 'RESULTS_PUBLISH',
        targetType: 'Result',
        targetId: firstTerm.id,
        summary: 'Published frozen First Term academic report card snapshots',
      },
    ],
  });

  console.log('🎉 Database seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Error seeding database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
