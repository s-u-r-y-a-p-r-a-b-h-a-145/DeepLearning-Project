export type AttentionState = 'Focused' | 'Distracted' | 'Sleepy' | 'Using Phone' | 'Looking Away';
export type MoodState = 'Happy' | 'Neutral' | 'Stressed' | 'Bored' | 'Curious';
export type UserRole = 'Admin' | 'Teacher';

export interface AttentionRecord {
  id?: string;
  sessionId: string;
  studentId: string;
  timestamp: string;
  focusScore: number;
  state: AttentionState;
  mood: MoodState;
  metadata?: any;
}

export type AttendanceStatus = 'Present' | 'Absent';

export interface Session {
  id: string;
  teacherId: string;
  classId: string;
  startTime: string;
  endTime?: string;
  status: 'active' | 'completed';
  averageFocus?: number;
  peakFocus?: number;
  studentCount?: number;
  attendance?: Record<string, AttendanceStatus>;
}

export interface Student {
  id: string;
  name: string;
  email?: string;
  photoUrl?: string;
  role?: UserRole;
  lastActive?: string;
}

export interface SessionSummary {
  avgFocus: number;
  mostCommonMood: string;
  focusDuration: number;
  distractedDuration: number;
  totalDuration: number;
  recordsCount: number;
  aiSummary?: string;
}

export interface AnalyticsSummary {
  averageFocus: number;
  stateDistribution: Record<AttentionState, number>;
  moodDistribution: Record<MoodState, number>;
  timeline: { time: string; score: number }[];
}

export interface ChatMessage {
  role: 'user' | 'model' | 'system';
  parts: { text: string }[];
}
