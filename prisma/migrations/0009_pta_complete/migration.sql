-- Alter School for PTA policy configuration
ALTER TABLE "School"
  ADD COLUMN IF NOT EXISTS "ptaSettingsJson" TEXT NOT NULL DEFAULT '{}';

-- CreateTable PtaMeeting
CREATE TABLE IF NOT EXISTS "PtaMeeting" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "meetingCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'GENERAL_PTA',
    "format" TEXT NOT NULL DEFAULT 'IN_PERSON',
    "venue" TEXT NOT NULL,
    "virtualMeetingLink" TEXT,
    "additionalInstructions" TEXT,
    "sessionId" TEXT,
    "termId" TEXT,
    "targetClassArmId" TEXT,
    "audienceType" TEXT NOT NULL DEFAULT 'ALL_PARENTS',
    "scheduledDate" TIMESTAMP(3) NOT NULL,
    "startTime" TEXT NOT NULL DEFAULT '10:00',
    "endTime" TEXT NOT NULL DEFAULT '12:00',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "organizerId" TEXT,
    "organizerName" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "publishedVersion" INTEGER NOT NULL DEFAULT 0,
    "rescheduledFrom" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaMeeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable PtaMeetingRevision
CREATE TABLE IF NOT EXISTS "PtaMeetingRevision" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "changeType" TEXT NOT NULL,
    "changeSummary" TEXT NOT NULL,
    "previousSnapshotJson" TEXT NOT NULL DEFAULT '{}',
    "newSnapshotJson" TEXT NOT NULL DEFAULT '{}',
    "changedById" TEXT,
    "changedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaMeetingRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable PtaInvitation
CREATE TABLE IF NOT EXISTS "PtaInvitation" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "studentId" TEXT,
    "classArmLabel" TEXT,
    "invitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "channel" TEXT NOT NULL DEFAULT 'IN_APP',
    "deliveryStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "deliveryFailureReason" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "directMessageId" TEXT,
    "rsvpStatus" TEXT NOT NULL DEFAULT 'INVITED',
    "proxyAttendeeName" TEXT,
    "proxyRelationship" TEXT,
    "rsvpNote" TEXT,
    "rsvpRespondedAt" TIMESTAMP(3),
    "rsvpUpdatedByStaffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable PtaAgendaItem
CREATE TABLE IF NOT EXISTS "PtaAgendaItem" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "presenterStaffId" TEXT,
    "presenterName" TEXT,
    "durationMinutes" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "publishedVersion" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaAgendaItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable PtaAttendance
CREATE TABLE IF NOT EXISTS "PtaAttendance" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "attendeeCategory" TEXT NOT NULL,
    "guardianId" TEXT,
    "staffId" TEXT,
    "studentId" TEXT,
    "attendeeName" TEXT NOT NULL,
    "classArmLabel" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PRESENT',
    "checkInTime" TIMESTAMP(3),
    "checkOutTime" TIMESTAMP(3),
    "recordedById" TEXT,
    "recordedByName" TEXT NOT NULL,
    "remarks" TEXT,
    "correctionHistoryJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable PtaMinutes
CREATE TABLE IF NOT EXISTS "PtaMinutes" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "presidingOfficerId" TEXT,
    "presidingOfficerName" TEXT,
    "minuteTakerId" TEXT,
    "minuteTakerName" TEXT,
    "attendeesSummary" TEXT,
    "openingRemarks" TEXT,
    "agendaDiscussions" TEXT,
    "keyObservations" TEXT,
    "parentContributions" TEXT,
    "decisionsSummary" TEXT,
    "resolutionsSummary" TEXT,
    "closingRemarks" TEXT,
    "nextMeetingDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "submittedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedByName" TEXT,
    "approvedAt" TIMESTAMP(3),
    "publishedById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaMinutes_pkey" PRIMARY KEY ("id")
);

-- CreateTable PtaMinutesRevision
CREATE TABLE IF NOT EXISTS "PtaMinutesRevision" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "minutesId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "revisionType" TEXT NOT NULL,
    "amendmentReason" TEXT,
    "snapshotJson" TEXT NOT NULL,
    "authorId" TEXT,
    "authorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaMinutesRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable PtaResolution
CREATE TABLE IF NOT EXISTS "PtaResolution" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "referenceCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "decisionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responsibleStaffId" TEXT,
    "responsibleName" TEXT,
    "responsibleDepartmentId" TEXT,
    "targetCompletionDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "supportingNotes" TEXT,
    "visibleToParents" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaResolution_pkey" PRIMARY KEY ("id")
);

-- CreateTable PtaFollowUpAction
CREATE TABLE IF NOT EXISTS "PtaFollowUpAction" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "resolutionId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "assignedStaffId" TEXT,
    "assignedDepartmentId" TEXT,
    "assignedToName" TEXT NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "progressNotes" TEXT,
    "progressHistoryJson" TEXT NOT NULL DEFAULT '[]',
    "completedAt" TIMESTAMP(3),
    "completedById" TEXT,
    "visibleToParents" BOOLEAN NOT NULL DEFAULT false,
    "lastNotifiedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaFollowUpAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable PtaParentFeedback
CREATE TABLE IF NOT EXISTS "PtaParentFeedback" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "meetingId" TEXT,
    "guardianId" TEXT NOT NULL,
    "studentId" TEXT,
    "feedbackType" TEXT NOT NULL DEFAULT 'PRE_MEETING_QUESTION',
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "adminReply" TEXT,
    "repliedById" TEXT,
    "repliedByName" TEXT,
    "repliedAt" TIMESTAMP(3),
    "isApprovedPublic" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaParentFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable PtaAttachment
CREATE TABLE IF NOT EXISTS "PtaAttachment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "agendaItemId" TEXT,
    "minutesId" TEXT,
    "resolutionId" TEXT,
    "actionId" TEXT,
    "scope" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "caption" TEXT,
    "visibleToParents" BOOLEAN NOT NULL DEFAULT false,
    "uploadedById" TEXT,
    "uploadedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtaAttachment_pkey" PRIMARY KEY ("id")
);

-- Indexes & Uniques
CREATE UNIQUE INDEX IF NOT EXISTS "PtaMeeting_meetingCode_key" ON "PtaMeeting"("meetingCode");
CREATE INDEX IF NOT EXISTS "PtaMeeting_schoolId_scheduledDate_idx" ON "PtaMeeting"("schoolId", "scheduledDate");
CREATE INDEX IF NOT EXISTS "PtaMeeting_schoolId_status_scheduledDate_idx" ON "PtaMeeting"("schoolId", "status", "scheduledDate");
CREATE INDEX IF NOT EXISTS "PtaMeeting_sessionId_termId_idx" ON "PtaMeeting"("sessionId", "termId");

CREATE INDEX IF NOT EXISTS "PtaMeetingRevision_meetingId_createdAt_idx" ON "PtaMeetingRevision"("meetingId", "createdAt");

CREATE UNIQUE INDEX IF NOT EXISTS "PtaInvitation_meetingId_guardianId_key" ON "PtaInvitation"("meetingId", "guardianId");
CREATE INDEX IF NOT EXISTS "PtaInvitation_guardianId_invitedAt_idx" ON "PtaInvitation"("guardianId", "invitedAt");
CREATE INDEX IF NOT EXISTS "PtaInvitation_meetingId_rsvpStatus_idx" ON "PtaInvitation"("meetingId", "rsvpStatus");

CREATE INDEX IF NOT EXISTS "PtaAgendaItem_meetingId_sortOrder_idx" ON "PtaAgendaItem"("meetingId", "sortOrder");

CREATE UNIQUE INDEX IF NOT EXISTS "PtaAttendance_meetingId_guardianId_key" ON "PtaAttendance"("meetingId", "guardianId");
CREATE UNIQUE INDEX IF NOT EXISTS "PtaAttendance_meetingId_staffId_key" ON "PtaAttendance"("meetingId", "staffId");
CREATE INDEX IF NOT EXISTS "PtaAttendance_meetingId_attendeeCategory_idx" ON "PtaAttendance"("meetingId", "attendeeCategory");

CREATE UNIQUE INDEX IF NOT EXISTS "PtaMinutes_meetingId_key" ON "PtaMinutes"("meetingId");
CREATE INDEX IF NOT EXISTS "PtaMinutesRevision_minutesId_createdAt_idx" ON "PtaMinutesRevision"("minutesId", "createdAt");

CREATE UNIQUE INDEX IF NOT EXISTS "PtaResolution_referenceCode_key" ON "PtaResolution"("referenceCode");
CREATE INDEX IF NOT EXISTS "PtaResolution_schoolId_status_idx" ON "PtaResolution"("schoolId", "status");
CREATE INDEX IF NOT EXISTS "PtaResolution_meetingId_idx" ON "PtaResolution"("meetingId");

CREATE INDEX IF NOT EXISTS "PtaFollowUpAction_schoolId_status_dueDate_idx" ON "PtaFollowUpAction"("schoolId", "status", "dueDate");
CREATE INDEX IF NOT EXISTS "PtaFollowUpAction_assignedStaffId_status_idx" ON "PtaFollowUpAction"("assignedStaffId", "status");
CREATE INDEX IF NOT EXISTS "PtaFollowUpAction_assignedDepartmentId_status_idx" ON "PtaFollowUpAction"("assignedDepartmentId", "status");

CREATE INDEX IF NOT EXISTS "PtaParentFeedback_schoolId_isApprovedPublic_createdAt_idx" ON "PtaParentFeedback"("schoolId", "isApprovedPublic", "createdAt");
CREATE INDEX IF NOT EXISTS "PtaParentFeedback_guardianId_createdAt_idx" ON "PtaParentFeedback"("guardianId", "createdAt");

CREATE INDEX IF NOT EXISTS "PtaAttachment_meetingId_scope_idx" ON "PtaAttachment"("meetingId", "scope");

-- Foreign Keys (Idempotent)
DO $$ BEGIN ALTER TABLE "PtaMeeting" ADD CONSTRAINT "PtaMeeting_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMeeting" ADD CONSTRAINT "PtaMeeting_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMeeting" ADD CONSTRAINT "PtaMeeting_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMeeting" ADD CONSTRAINT "PtaMeeting_targetClassArmId_fkey" FOREIGN KEY ("targetClassArmId") REFERENCES "ClassArm"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMeeting" ADD CONSTRAINT "PtaMeeting_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMeeting" ADD CONSTRAINT "PtaMeeting_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PtaMeetingRevision" ADD CONSTRAINT "PtaMeetingRevision_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMeetingRevision" ADD CONSTRAINT "PtaMeetingRevision_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "PtaMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMeetingRevision" ADD CONSTRAINT "PtaMeetingRevision_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PtaInvitation" ADD CONSTRAINT "PtaInvitation_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaInvitation" ADD CONSTRAINT "PtaInvitation_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "PtaMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaInvitation" ADD CONSTRAINT "PtaInvitation_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "Guardian"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaInvitation" ADD CONSTRAINT "PtaInvitation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaInvitation" ADD CONSTRAINT "PtaInvitation_rsvpUpdatedByStaffId_fkey" FOREIGN KEY ("rsvpUpdatedByStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PtaAgendaItem" ADD CONSTRAINT "PtaAgendaItem_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAgendaItem" ADD CONSTRAINT "PtaAgendaItem_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "PtaMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAgendaItem" ADD CONSTRAINT "PtaAgendaItem_presenterStaffId_fkey" FOREIGN KEY ("presenterStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PtaAttendance" ADD CONSTRAINT "PtaAttendance_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttendance" ADD CONSTRAINT "PtaAttendance_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "PtaMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttendance" ADD CONSTRAINT "PtaAttendance_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "Guardian"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttendance" ADD CONSTRAINT "PtaAttendance_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttendance" ADD CONSTRAINT "PtaAttendance_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttendance" ADD CONSTRAINT "PtaAttendance_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PtaMinutes" ADD CONSTRAINT "PtaMinutes_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMinutes" ADD CONSTRAINT "PtaMinutes_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "PtaMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMinutes" ADD CONSTRAINT "PtaMinutes_presidingOfficerId_fkey" FOREIGN KEY ("presidingOfficerId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMinutes" ADD CONSTRAINT "PtaMinutes_minuteTakerId_fkey" FOREIGN KEY ("minuteTakerId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMinutes" ADD CONSTRAINT "PtaMinutes_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMinutes" ADD CONSTRAINT "PtaMinutes_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMinutes" ADD CONSTRAINT "PtaMinutes_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PtaMinutesRevision" ADD CONSTRAINT "PtaMinutesRevision_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMinutesRevision" ADD CONSTRAINT "PtaMinutesRevision_minutesId_fkey" FOREIGN KEY ("minutesId") REFERENCES "PtaMinutes"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaMinutesRevision" ADD CONSTRAINT "PtaMinutesRevision_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PtaResolution" ADD CONSTRAINT "PtaResolution_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaResolution" ADD CONSTRAINT "PtaResolution_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "PtaMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaResolution" ADD CONSTRAINT "PtaResolution_responsibleStaffId_fkey" FOREIGN KEY ("responsibleStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaResolution" ADD CONSTRAINT "PtaResolution_responsibleDepartmentId_fkey" FOREIGN KEY ("responsibleDepartmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaResolution" ADD CONSTRAINT "PtaResolution_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PtaFollowUpAction" ADD CONSTRAINT "PtaFollowUpAction_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaFollowUpAction" ADD CONSTRAINT "PtaFollowUpAction_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "PtaMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaFollowUpAction" ADD CONSTRAINT "PtaFollowUpAction_resolutionId_fkey" FOREIGN KEY ("resolutionId") REFERENCES "PtaResolution"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaFollowUpAction" ADD CONSTRAINT "PtaFollowUpAction_assignedStaffId_fkey" FOREIGN KEY ("assignedStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaFollowUpAction" ADD CONSTRAINT "PtaFollowUpAction_assignedDepartmentId_fkey" FOREIGN KEY ("assignedDepartmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaFollowUpAction" ADD CONSTRAINT "PtaFollowUpAction_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaFollowUpAction" ADD CONSTRAINT "PtaFollowUpAction_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PtaParentFeedback" ADD CONSTRAINT "PtaParentFeedback_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaParentFeedback" ADD CONSTRAINT "PtaParentFeedback_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "PtaMeeting"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaParentFeedback" ADD CONSTRAINT "PtaParentFeedback_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "Guardian"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaParentFeedback" ADD CONSTRAINT "PtaParentFeedback_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaParentFeedback" ADD CONSTRAINT "PtaParentFeedback_repliedById_fkey" FOREIGN KEY ("repliedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "PtaAttachment" ADD CONSTRAINT "PtaAttachment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttachment" ADD CONSTRAINT "PtaAttachment_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "PtaMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttachment" ADD CONSTRAINT "PtaAttachment_agendaItemId_fkey" FOREIGN KEY ("agendaItemId") REFERENCES "PtaAgendaItem"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttachment" ADD CONSTRAINT "PtaAttachment_minutesId_fkey" FOREIGN KEY ("minutesId") REFERENCES "PtaMinutes"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttachment" ADD CONSTRAINT "PtaAttachment_resolutionId_fkey" FOREIGN KEY ("resolutionId") REFERENCES "PtaResolution"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttachment" ADD CONSTRAINT "PtaAttachment_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "PtaFollowUpAction"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "PtaAttachment" ADD CONSTRAINT "PtaAttachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
