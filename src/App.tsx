import React, { Component, useState, useEffect, useRef } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, AreaChart, Area
} from 'recharts';
import { ChatBot } from './components/ChatBot';
import { ProductivityHub } from './components/ProductivityHub';
import { 
  Camera, LayoutDashboard, History, Users, Settings, 
  AlertCircle, CheckCircle2, Clock, Play, Square,
  ChevronRight, MoreVertical, LogOut, BrainCircuit,
  Download, Plus, UserPlus, Smile, Meh, Frown, Ghost, Search,
  X, Mail, MessageSquare, Sparkles, TrendingUp
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { 
  collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, 
  doc, updateDoc, limit, where, getDocs, deleteDoc, getDocFromServer
} from 'firebase/firestore';
import { signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User } from 'firebase/auth';
import { db, auth } from './firebase';
import { analyzeAttention, generateSessionSummary } from './services/aiService';
import { AttentionRecord, Session, AttentionState, Student, MoodState, UserRole, SessionSummary, AttendanceStatus } from './types';

// --- Connection Test ---
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log("Firestore connection verified.");
  } catch (error) {
    if(error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration. The client is offline.");
    }
  }
}
testConnection();

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Error Handling ---

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends (Component as any) {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  render() {
    const { hasError, error } = this.state;
    if (hasError) {
      let message = "Something went wrong.";
      try {
        const parsed = JSON.parse(error?.message || "");
        if (parsed.error && parsed.error.includes("permission-denied")) {
          message = "Access Denied: You don't have permission to view this data. Please check your account roles.";
        }
      } catch (e) {
        message = error?.message || message;
      }

      return (
        <div className="min-h-screen bg-black flex items-center justify-center p-6 text-center">
          <div className="max-w-md">
            <AlertCircle size={48} className="text-rose-500 mx-auto mb-4" />
            <h2 className="text-2xl font-bold text-white mb-2">Application Error</h2>
            <p className="text-zinc-400 mb-6">{message}</p>
            <button 
              onClick={() => window.location.reload()}
              className="bg-zinc-800 text-white px-6 py-2 rounded-xl hover:bg-zinc-700 transition-colors"
            >
              Retry
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- Components ---

const SidebarItem = ({ icon: Icon, label, active, onClick }: any) => (
  <button
    onClick={onClick}
    className={cn(
      "flex items-center gap-3 w-full px-4 py-3 rounded-xl transition-all duration-200",
      active 
        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" 
        : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200"
    )}
  >
    <Icon size={20} />
    <span className="font-medium">{label}</span>
  </button>
);

// --- Components ---

const StudentDetailsModal = ({ student, records, onClose }: { student: Student, records: AttentionRecord[], onClose: () => void }) => {
  const studentRecords = records.filter(r => r.studentId === student.id);
  const avgFocus = Math.round(studentRecords.reduce((acc, r) => acc + r.focusScore, 0) / (studentRecords.length || 1));
  const moodCounts = studentRecords.reduce((acc: any, r) => {
    acc[r.mood] = (acc[r.mood] || 0) + 1;
    return acc;
  }, {});

  const moodData = Object.entries(moodCounts).map(([name, value]) => ({ name, value }));

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="bg-zinc-900 border border-zinc-800 w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-[2.5rem] p-8 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex justify-between items-start mb-8">
          <div className="flex items-center gap-6">
            <div className="w-20 h-20 bg-gradient-to-br from-emerald-500 to-blue-600 rounded-3xl flex items-center justify-center text-3xl font-bold text-white shadow-lg shadow-emerald-500/20">
              {student.name.charAt(0)}
            </div>
            <div>
              <h2 className="text-3xl font-bold text-white mb-1">{student.name}</h2>
              <p className="text-zinc-500 flex items-center gap-2">
                <Mail size={14} /> {student.email || 'No email provided'}
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-3 hover:bg-zinc-800 rounded-2xl text-zinc-500 transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl">
            <div className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-2">Average Focus</div>
            <div className="text-4xl font-bold text-emerald-400">{avgFocus}%</div>
          </div>
          <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl">
            <div className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-2">Total Insights</div>
            <div className="text-4xl font-bold text-blue-400">{studentRecords.length}</div>
          </div>
          <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl">
            <div className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-2">Primary Mood</div>
            <div className="text-4xl font-bold text-amber-400">
              {Object.entries(moodCounts).sort((a: any, b: any) => (b[1] as number) - (a[1] as number))[0]?.[0] || 'N/A'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl">
            <h3 className="text-lg font-bold mb-6">Focus History</h3>
            <div className="h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={studentRecords.slice().reverse()}>
                  <defs>
                    <linearGradient id="colorFocus" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="timestamp" hide />
                  <YAxis stroke="#71717a" fontSize={12} domain={[0, 100]} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '12px' }}
                    itemStyle={{ color: '#10b981' }}
                    labelFormatter={(label) => new Date(label).toLocaleTimeString()}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="focusScore" 
                    stroke="#10b981" 
                    fillOpacity={1} 
                    fill="url(#colorFocus)" 
                    strokeWidth={3}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl">
            <h3 className="text-lg font-bold mb-6">Emotional Analysis</h3>
            <div className="h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={moodData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="name" stroke="#71717a" fontSize={12} />
                  <YAxis stroke="#71717a" fontSize={12} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '12px' }}
                  />
                  <Bar dataKey="value" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="mt-8">
          <h3 className="text-lg font-bold mb-4">Recent Observations</h3>
          <div className="space-y-3">
            {studentRecords.slice(0, 5).map(record => (
              <div key={record.id} className="bg-zinc-800/50 p-4 rounded-2xl border border-zinc-700/50 flex justify-between items-center">
                <div className="flex items-center gap-4">
                  <div className={cn(
                    "w-2 h-2 rounded-full",
                    record.state === 'Focused' ? "bg-emerald-500" : "bg-rose-500"
                  )} />
                  <div>
                    <div className="text-sm font-bold text-white">{record.state}</div>
                    <div className="text-xs text-zinc-500 italic">"{record.metadata?.reason || 'No reason provided'}"</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-mono text-zinc-500">{new Date(record.timestamp).toLocaleTimeString()}</div>
                  <div className="text-xs font-bold text-emerald-400">{record.focusScore}%</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

const AttendanceModal = ({ students, onStart, onClose }: { 
  students: Student[]; 
  onStart: (attendance: Record<string, AttendanceStatus>) => void;
  onClose: () => void;
}) => {
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus>>(
    Object.fromEntries(students.map(s => [s.id, 'Present']))
  );

  const toggleAttendance = (studentId: string) => {
    setAttendance(prev => ({
      ...prev,
      [studentId]: prev[studentId] === 'Present' ? 'Absent' : 'Present'
    }));
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="bg-zinc-900 border border-zinc-800 w-full max-w-xl rounded-[2.5rem] overflow-hidden shadow-2xl"
      >
        <div className="p-8 md:p-10">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h2 className="text-2xl font-bold text-white mb-1">Attendance Check</h2>
              <p className="text-zinc-500 text-sm">Mark students present or absent before starting the session</p>
            </div>
            <button onClick={onClose} className="p-2 hover:bg-zinc-800 rounded-xl text-zinc-500 transition-colors">
              <X size={20} />
            </button>
          </div>

          <div className="max-h-[400px] overflow-y-auto pr-2 space-y-3 mb-8 custom-scrollbar">
            {students.map(student => (
              <div 
                key={student.id}
                onClick={() => toggleAttendance(student.id)}
                className={cn(
                  "flex items-center justify-between p-4 rounded-2xl border transition-all cursor-pointer",
                  attendance[student.id] === 'Present' 
                    ? "bg-emerald-500/5 border-emerald-500/20" 
                    : "bg-rose-500/5 border-rose-500/20 opacity-60"
                )}
              >
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 font-bold">
                    {student.name.charAt(0)}
                  </div>
                  <div>
                    <div className="font-semibold text-white">{student.name}</div>
                    <div className="text-xs text-zinc-500">{student.id}</div>
                  </div>
                </div>
                <div className={cn(
                  "px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider",
                  attendance[student.id] === 'Present' 
                    ? "bg-emerald-500/20 text-emerald-400" 
                    : "bg-rose-500/20 text-rose-400"
                )}>
                  {attendance[student.id]}
                </div>
              </div>
            ))}
          </div>

          <button
            onClick={() => onStart(attendance)}
            className="w-full bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-4 rounded-2xl transition-all shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-3"
          >
            <Camera size={20} />
            Start Session Now
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};

const SessionSummaryModal = ({ summary, onClose }: { summary: SessionSummary; onClose: () => void }) => {
  if (!summary) return null;

  const durationData = [
    { name: 'Focused', value: summary.focusDuration, color: '#10b981' },
    { name: 'Distracted', value: summary.distractedDuration, color: '#f43f5e' },
  ];

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="bg-zinc-900 border border-zinc-800 w-full max-w-2xl rounded-[2.5rem] overflow-hidden shadow-2xl"
      >
        <div className="p-8 md:p-12">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h2 className="text-3xl font-bold text-white mb-2">Session Summary</h2>
              <p className="text-zinc-500">Performance insights from the completed session</p>
            </div>
            <button 
              onClick={onClose}
              className="p-3 hover:bg-zinc-800 rounded-2xl text-zinc-500 transition-colors"
            >
              <X size={24} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
            <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl text-center">
              <div className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-2">Avg Focus</div>
              <div className="text-4xl font-bold text-emerald-400">{summary.avgFocus}%</div>
            </div>
            <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl text-center">
              <div className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-2">Top Mood</div>
              <div className="text-4xl font-bold text-blue-400">{summary.mostCommonMood}</div>
            </div>
            <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl text-center">
              <div className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-2">Samples</div>
              <div className="text-4xl font-bold text-amber-400">{summary.recordsCount}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
            <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl">
              <h3 className="text-lg font-bold mb-6">Focus vs Distraction</h3>
              <div className="h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={durationData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {durationData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '12px' }}
                      formatter={(value: number) => [`${Math.round(value)}s`, 'Duration']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex justify-center gap-6 mt-4">
                {durationData.map(item => (
                  <div key={item.name} className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="text-xs text-zinc-400">{item.name}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-center space-y-6">
              <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-bold text-zinc-400">Focus Time</span>
                  <span className="text-sm font-bold text-emerald-400">{Math.round(summary.focusDuration)}s</span>
                </div>
                <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${(summary.focusDuration / summary.totalDuration) * 100}%` }}
                    className="h-full bg-emerald-500"
                  />
                </div>
              </div>
              <div className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-3xl">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-bold text-zinc-400">Distraction Time</span>
                  <span className="text-sm font-bold text-rose-400">{Math.round(summary.distractedDuration)}s</span>
                </div>
                <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${(summary.distractedDuration / summary.totalDuration) * 100}%` }}
                    className="h-full bg-rose-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {summary.aiSummary && (
            <div className="bg-emerald-500/5 border border-emerald-500/20 p-6 rounded-3xl mb-8">
              <div className="flex items-center gap-2 mb-4">
                <BrainCircuit className="text-emerald-400" size={20} />
                <h3 className="text-lg font-bold text-white">AI Insights</h3>
              </div>
              <p className="text-zinc-300 leading-relaxed italic">
                "{summary.aiSummary}"
              </p>
            </div>
          )}

          <button 
            onClick={onClose}
            className="w-full py-4 bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-2xl transition-all shadow-lg shadow-emerald-500/20"
          >
            Done
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};

const StatCard = ({ label, value, trend, icon: Icon, color }: any) => (
  <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-2xl">
    <div className="flex justify-between items-start mb-4">
      <div className={cn("p-2 rounded-lg", color)}>
        <Icon size={20} className="text-white" />
      </div>
      {trend && (
        <span className={cn(
          "text-xs font-medium px-2 py-1 rounded-full",
          trend > 0 ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"
        )}>
          {trend > 0 ? '+' : ''}{trend}%
        </span>
      )}
    </div>
    <div className="text-2xl font-bold text-white mb-1">{value}</div>
    <div className="text-sm text-zinc-500">{label}</div>
  </div>
);

// --- Main App ---

const GUEST_USER = {
  uid: 'guest-teacher',
  displayName: 'Guest Teacher',
  email: 'guest@edufocus.ai',
  photoURL: 'https://picsum.photos/seed/guest/100/100'
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isRecording, setIsRecording] = useState(false);
  const [currentSession, setCurrentSession] = useState<Session | null>(null);
  const [records, setRecords] = useState<AttentionRecord[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [lastAnalysis, setLastAnalysis] = useState<{state: string, mood: string, score: number, reason: string} | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStatus, setAnalysisStatus] = useState<string>("Idle");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(false);
  const [analysisInterval, setAnalysisInterval] = useState(60000); // Default to 60s for safety
  const [isTabActive, setIsTabActive] = useState(true);
  const [userRole, setUserRole] = useState<UserRole>('Teacher');
  const [selectedDashboardStudent, setSelectedDashboardStudent] = useState<string | 'all'>('all');
  const [viewMode, setViewMode] = useState<'overview' | 'detailed'>('overview');
  const [viewingStudentDetails, setViewingStudentDetails] = useState<Student | null>(null);
  const [sessionSummary, setSessionSummary] = useState<SessionSummary | null>(null);
  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [isAnalysisPaused, setIsAnalysisPaused] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatMode, setChatMode] = useState<'student' | 'teacher'>('student');
  
  const currentUser = user || (GUEST_USER as any);
  
  // Student Management State
  const [newStudentName, setNewStudentName] = useState("");
  const [newStudentEmail, setNewStudentEmail] = useState("");
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsTabActive(!document.hidden);
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  // Camera Management useEffect
  useEffect(() => {
    const initCamera = async () => {
      if (isRecording && activeTab === 'live') {
        try {
          if (!streamRef.current) {
            console.log("Requesting camera stream...");
            streamRef.current = await navigator.mediaDevices.getUserMedia({ 
              video: { 
                facingMode: 'environment',
                width: { ideal: 1280 },
                height: { ideal: 720 }
              } 
            });
          }
          
          if (videoRef.current && videoRef.current.srcObject !== streamRef.current) {
            console.log("Attaching stream to video element");
            videoRef.current.srcObject = streamRef.current;
            // Ensure video plays
            try {
              await videoRef.current.play();
            } catch (e) {
              console.log("Auto-play prevented or video already playing");
            }
          }
        } catch (error) {
          console.error("Camera initialization failed:", error);
          setAnalysisStatus("Camera Error: Access Denied");
        }
      }
    };

    initCamera();
  }, [isRecording, activeTab]);

  // Cleanup camera on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // Analysis Loop
  useEffect(() => {
    let interval: any;
    if (isRecording && currentSession && !isQuotaExceeded && isTabActive && !isAnalysisPaused) {
      console.log("Starting analysis loop for session:", currentSession.id, "Interval:", analysisInterval);
      interval = setInterval(() => {
        captureAndAnalyze();
      }, analysisInterval);
    }
    return () => {
      if (interval) {
        console.log("Stopping analysis loop");
        clearInterval(interval);
      }
    };
  }, [isRecording, currentSession?.id, isQuotaExceeded, isTabActive, analysisInterval, isAnalysisPaused]);

  useEffect(() => {
    if (!user) return;
    
    // Listen for recent records
    const q = query(
      collection(db, 'attention_records'),
      orderBy('timestamp', 'desc'),
      limit(50)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as AttentionRecord));
      setRecords(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'attention_records');
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user) return;

    // Listen for students
    const q = query(collection(db, 'students'), orderBy('name'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Student));
      setStudents(data);
      if (data.length > 0 && !selectedStudentId) {
        setSelectedStudentId(data[0].id);
      }
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user) return;

    // Listen for sessions
    const q = query(collection(db, 'sessions'), orderBy('startTime', 'desc'), limit(20));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Session));
      setSessions(data);
    });

    return () => unsubscribe();
  }, [user]);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    setLoginError(null);
    try {
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      if (error.code === 'auth/popup-closed-by-user') {
        setLoginError("Login popup was closed. Please try again.");
      } else {
        console.error("Login failed", error);
        setLoginError("An unexpected error occurred during login.");
      }
    }
  };

  const startSession = async (attendance?: Record<string, AttendanceStatus>) => {
    if (!currentUser) return;
    
    // Guard against React event objects being passed as attendance
    const validAttendance = (attendance && typeof attendance === 'object' && !('nativeEvent' in (attendance as any))) 
      ? attendance 
      : undefined;

    if (!validAttendance && students.length > 0) {
      setShowAttendanceModal(true);
      return;
    }

    try {
      // Camera will be initialized by the useEffect hook when isRecording becomes true
      
      const sessionData = {
        teacherId: currentUser.uid,
        classId: "CS-101",
        startTime: new Date().toISOString(),
        status: 'active' as const,
        attendance: validAttendance || {}
      };
      
      const docRef = await addDoc(collection(db, 'sessions'), sessionData);
      setCurrentSession({ id: docRef.id, ...sessionData });
      setIsRecording(true);
      setShowAttendanceModal(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'sessions');
    }
  };

  const stopSession = async () => {
    if (currentSession) {
      try {
        await updateDoc(doc(db, 'sessions', currentSession.id), {
          status: 'completed',
          endTime: new Date().toISOString()
        });

        // Calculate summary
        const q = query(
          collection(db, 'attention_records'),
          where('sessionId', '==', currentSession.id)
        );
        const snapshot = await getDocs(q);
        const sessionRecords = snapshot.docs.map(doc => doc.data() as AttentionRecord);

        if (sessionRecords.length > 0) {
          const avgFocus = Math.round(sessionRecords.reduce((acc, r) => acc + r.focusScore, 0) / sessionRecords.length);
          
          const moodCounts: Record<string, number> = {};
          sessionRecords.forEach(r => {
            moodCounts[r.mood] = (moodCounts[r.mood] || 0) + 1;
          });
          const mostCommonMood = Object.entries(moodCounts).sort((a: any, b: any) => (b[1] as number) - (a[1] as number))[0][0];
          
          const focusedCount = sessionRecords.filter(r => r.state === 'Focused').length;
          const distractedCount = sessionRecords.length - focusedCount;
          
          // Generate AI Summary
          const aiSummary = await generateSessionSummary(sessionRecords);
          
          setSessionSummary({
            avgFocus,
            mostCommonMood,
            focusDuration: focusedCount * (analysisInterval / 1000),
            distractedDuration: distractedCount * (analysisInterval / 1000),
            totalDuration: sessionRecords.length * (analysisInterval / 1000),
            recordsCount: sessionRecords.length,
            aiSummary
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${currentSession.id}`);
      }
    }
    
    if (streamRef.current) {
      const tracks = streamRef.current.getTracks();
      tracks.forEach(track => track.stop());
      streamRef.current = null;
    }
    
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    
    setIsRecording(false);
    setCurrentSession(null);
    setLastAnalysis(null);
    setIsQuotaExceeded(false);
    if ((window as any).quotaTimeout) {
      clearTimeout((window as any).quotaTimeout);
      (window as any).quotaTimeout = null;
    }
  };

  const captureAndAnalyze = async () => {
    if (!videoRef.current || !canvasRef.current || !currentSession || isAnalyzing) {
      console.log("Skipping analysis:", { 
        video: !!videoRef.current, 
        canvas: !!canvasRef.current, 
        session: !!currentSession, 
        analyzing: isAnalyzing 
      });
      return;
    }

    const canvas = canvasRef.current;
    const video = videoRef.current;
    
    if (video.videoWidth === 0 || video.videoHeight === 0) {
      console.log("Video not ready yet");
      return;
    }

    setIsAnalyzing(true);
    setAnalysisStatus("Capturing frame...");
    try {
      if (isQuotaExceeded) {
        setAnalysisStatus("AI Analysis Limit Reached. Waiting for reset...");
        return;
      }

      // Resize to a reasonable resolution for AI
      const MAX_WIDTH = 800;
      const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
      canvas.width = video.videoWidth * scale;
      canvas.height = video.videoHeight * scale;
      
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setAnalysisStatus("Failed to get canvas context");
        return;
      }

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const base64 = canvas.toDataURL('image/jpeg', 0.7);
      
      setAnalysisStatus("Sending to Gemini AI...");
      console.log("Sending frame to AI...");
      const result = await analyzeAttention(base64);
      console.log("AI Result:", result);
      setLastAnalysis(result);
      setAnalysisStatus("Analysis complete");
      setIsQuotaExceeded(false);

      await addDoc(collection(db, 'attention_records'), {
        sessionId: currentSession.id,
        studentId: selectedStudentId || "unknown",
        timestamp: new Date().toISOString(),
        focusScore: result.score,
        state: result.state,
        mood: result.mood,
        metadata: { reason: result.reason }
      });
    } catch (error: any) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      const msg = errorMessage.toUpperCase();
      const isQuotaError = msg.includes("QUOTA_EXCEEDED") || 
                          msg.includes("RESOURCE_EXHAUSTED") || 
                          msg.includes("429") ||
                          msg.includes("LIMIT_EXCEEDED");
      
      if (isQuotaError) {
        setIsQuotaExceeded(true);
        setAnalysisStatus("AI Analysis Limit Reached. Auto-retrying in 60s...");
        
        // Clear any existing timeout
        if ((window as any).quotaTimeout) clearTimeout((window as any).quotaTimeout);
        
        // Auto-retry after 60 seconds
        (window as any).quotaTimeout = setTimeout(() => {
          if (isRecording) {
            retryAnalysis();
          }
        }, 60000);
      } else if (msg.includes("TRANSIENT_RPC_ERROR")) {
        setAnalysisStatus("Network glitch. Retrying in 5s...");
        
        // Clear any existing timeout
        if ((window as any).quotaTimeout) clearTimeout((window as any).quotaTimeout);
        
        // Auto-retry after 5 seconds
        (window as any).quotaTimeout = setTimeout(() => {
          if (isRecording) {
            retryAnalysis();
          }
        }, 5000);
      } else {
        console.error("Analysis error:", error);
        setAnalysisStatus(`Error: ${errorMessage}`);
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const addStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentName.trim()) return;
    try {
      await addDoc(collection(db, 'students'), {
        name: newStudentName,
        email: newStudentEmail,
        photoUrl: `https://picsum.photos/seed/${newStudentName}/100/100`
      });
      setNewStudentName("");
      setNewStudentEmail("");
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'students');
    }
  };

  const deleteSession = async (id: string) => {
    if (userRole !== 'Admin') return;
    if (!window.confirm("Are you sure you want to delete this session? This will not delete the associated records.")) return;
    
    try {
      await deleteDoc(doc(db, 'sessions', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `sessions/${id}`);
    }
  };

  const exportData = () => {
    if (records.length === 0) return;

    // Create CSV header
    const headers = [
      "Record ID", "Session ID", "Class ID", "Teacher ID", "Student ID", 
      "Student Name", "Timestamp", "Focus Score", "Attention State", 
      "Mood State", "AI Analysis Reason"
    ];
    
    // Map records to CSV rows
    const rows = records.map(r => {
      const student = students.find(s => s.id === r.studentId);
      const session = sessions.find(s => s.id === r.sessionId);
      return [
        r.id || "N/A",
        r.sessionId,
        session?.classId || "N/A",
        session?.teacherId || "N/A",
        r.studentId,
        student ? student.name : "Unknown",
        new Date(r.timestamp).toISOString(),
        r.focusScore,
        r.state,
        r.mood,
        `"${r.metadata?.reason?.replace(/"/g, '""') || ""}"` // Escape quotes for CSV
      ];
    });

    // Combine headers and rows
    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `EduFocus_Detailed_Report_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getMoodIcon = (mood: string) => {
    switch (mood) {
      case 'Happy': return <Smile className="text-emerald-400" size={16} />;
      case 'Neutral': return <Meh className="text-blue-400" size={16} />;
      case 'Stressed': return <Frown className="text-rose-400" size={16} />;
      case 'Bored': return <Ghost className="text-zinc-400" size={16} />;
      case 'Curious': return <BrainCircuit className="text-amber-400" size={16} />;
      default: return <Meh className="text-zinc-400" size={16} />;
    }
  };

  const retryAnalysis = () => {
    if (isAnalyzing) return;
    if ((window as any).quotaTimeout) {
      clearTimeout((window as any).quotaTimeout);
      (window as any).quotaTimeout = null;
    }
    setIsQuotaExceeded(false);
    setAnalysisStatus("Retrying analysis...");
    captureAndAnalyze();
  };

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <BrainCircuit size={48} className="text-emerald-400 animate-pulse" />
          <div className="text-zinc-500 text-sm font-medium tracking-widest uppercase">Initializing EduFocus...</div>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-black text-zinc-100 flex">
      {/* Sidebar */}
      <aside className="w-72 border-r border-zinc-800 p-6 flex flex-col">
        <div className="flex items-center gap-3 mb-10 px-2">
          <BrainCircuit className="text-emerald-400" size={28} />
          <span className="text-xl font-bold tracking-tight">EduFocus AI</span>
        </div>

        <nav className="space-y-2 flex-1">
          <SidebarItem 
            icon={LayoutDashboard} 
            label="Dashboard" 
            active={activeTab === 'dashboard'} 
            onClick={() => setActiveTab('dashboard')} 
          />
          <SidebarItem 
            icon={Camera} 
            label="Live Monitor" 
            active={activeTab === 'live'} 
            onClick={() => setActiveTab('live')} 
          />
          <SidebarItem 
            icon={History} 
            label="Sessions" 
            active={activeTab === 'sessions'} 
            onClick={() => setActiveTab('sessions')} 
          />
          <SidebarItem 
            icon={Users} 
            label="Students" 
            active={activeTab === 'students'} 
            onClick={() => setActiveTab('students')} 
          />
          <SidebarItem 
            icon={TrendingUp} 
            label="Productivity" 
            active={activeTab === 'productivity'} 
            onClick={() => setActiveTab('productivity')} 
          />
        </nav>

        <div className="mt-4 p-4 bg-zinc-900/50 border border-zinc-800 rounded-2xl">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-zinc-500 uppercase tracking-widest">View Mode</span>
            <span className={cn(
              "text-[10px] font-bold px-2 py-0.5 rounded-full",
              userRole === 'Admin' ? "bg-amber-500/10 text-amber-400" : "bg-blue-500/10 text-blue-400"
            )}>
              {userRole}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button 
              onClick={() => setUserRole('Teacher')}
              className={cn(
                "text-[10px] font-bold py-2 rounded-lg transition-all",
                userRole === 'Teacher' ? "bg-zinc-800 text-white" : "text-zinc-500 hover:text-zinc-300"
              )}
            >
              Teacher
            </button>
            <button 
              onClick={() => setUserRole('Admin')}
              className={cn(
                "text-[10px] font-bold py-2 rounded-lg transition-all",
                userRole === 'Admin' ? "bg-zinc-800 text-white" : "text-zinc-500 hover:text-zinc-300"
              )}
            >
              Admin
            </button>
          </div>
        </div>

        <div className="mt-auto pt-6 border-t border-zinc-800">
          <div className="flex items-center gap-3 px-2 mb-6">
            <img 
              src={currentUser.photoURL || "https://picsum.photos/seed/user/100/100"} 
              className="w-10 h-10 rounded-full border border-zinc-700" 
              alt="User" 
            />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold truncate">{currentUser.displayName}</div>
              <div className="text-xs text-zinc-500 truncate">{currentUser.email}</div>
            </div>
          </div>
          {user ? (
            <button 
              onClick={() => auth.signOut()}
              className="flex items-center gap-3 w-full px-4 py-3 text-zinc-400 hover:text-rose-400 transition-colors"
            >
              <LogOut size={20} />
              <span className="font-medium">Sign Out</span>
            </button>
          ) : (
            <button 
              onClick={handleLogin}
              className="flex items-center gap-3 w-full px-4 py-3 text-emerald-400 hover:text-emerald-300 transition-colors"
            >
              <LogOut size={20} className="rotate-180" />
              <span className="font-medium">Sign In with Google</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-8 relative">
        <header className="flex justify-between items-center mb-10">
          <div>
            <h2 className="text-sm font-bold text-emerald-400 uppercase tracking-[0.2em] mb-1">
              {activeTab === 'productivity' ? 'Analytical Hub' : 'Class Performance'}
            </h2>
            <h1 className="text-3xl font-bold text-white capitalize">
              {activeTab === 'dashboard' ? 'Overview' : 
               activeTab === 'live' ? 'Live Analytics' : 
               activeTab === 'sessions' ? 'Session History' : 
               activeTab === 'productivity' ? 'Productivity Hub' : 'Student Management'}
            </h1>
          </div>
          
          <div className="flex items-center gap-4">
            <button 
              onClick={() => { setChatMode('student'); setIsChatOpen(true); }}
              className="p-3 bg-zinc-900 border border-zinc-800 rounded-xl text-zinc-400 hover:text-emerald-400 hover:border-emerald-500/20 transition-all flex items-center gap-2"
              title="Student Support Chat"
            >
              <MessageSquare size={18} />
              <span className="text-xs font-bold uppercase tracking-widest">Help</span>
            </button>
            {(userRole === 'Admin' || userRole === 'Teacher') && (
              <button 
                onClick={() => { setChatMode('teacher'); setIsChatOpen(true); }}
                className="p-3 bg-zinc-900 border border-zinc-800 rounded-xl text-zinc-400 hover:text-amber-400 hover:border-amber-500/20 transition-all flex items-center gap-2"
                title="Staff Secured Chat"
              >
                <Sparkles size={18} />
                <span className="text-xs font-bold uppercase tracking-widest">AI Expert</span>
              </button>
            )}
            <div className="h-10 w-[1px] bg-zinc-800 mx-2" />
            <button 
              onClick={exportData}
              className="bg-zinc-800 text-white px-6 py-3 rounded-xl font-semibold flex items-center gap-2 hover:bg-zinc-700 transition-colors border border-zinc-700"
            >
              <Download size={18} />
              Export Report
            </button>
            {!isRecording ? (
              <button 
                onClick={() => startSession()}
                className="bg-emerald-500 text-white px-6 py-3 rounded-xl font-semibold flex items-center gap-2 hover:bg-emerald-600 transition-colors shadow-lg shadow-emerald-500/20"
              >
                <Play size={18} fill="currentColor" />
                Start Session
              </button>
            ) : (
              <button 
                onClick={stopSession}
                className="bg-rose-500 text-white px-6 py-3 rounded-xl font-semibold flex items-center gap-2 hover:bg-rose-600 transition-colors shadow-lg shadow-rose-500/20"
              >
                <Square size={18} fill="currentColor" />
                Stop Session
              </button>
            )}
          </div>
        </header>

        <AnimatePresence mode="wait">
          {activeTab === 'dashboard' && (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-8"
            >
              {/* Dashboard Header Controls */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-zinc-900/30 p-4 rounded-2xl border border-zinc-800/50">
                <div className="flex items-center gap-4">
                  <div className="flex bg-zinc-800 rounded-xl p-1">
                    <button 
                      onClick={() => setViewMode('overview')}
                      className={cn(
                        "px-4 py-2 rounded-lg text-xs font-bold transition-all",
                        viewMode === 'overview' ? "bg-zinc-700 text-white shadow-sm" : "text-zinc-500 hover:text-zinc-300"
                      )}
                    >
                      Overview
                    </button>
                    <button 
                      onClick={() => setViewMode('detailed')}
                      className={cn(
                        "px-4 py-2 rounded-lg text-xs font-bold transition-all",
                        viewMode === 'detailed' ? "bg-zinc-700 text-white shadow-sm" : "text-zinc-500 hover:text-zinc-300"
                      )}
                    >
                      Detailed
                    </button>
                  </div>
                  
                  <div className="h-8 w-px bg-zinc-800 hidden md:block" />
                  
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Filter:</span>
                    <select 
                      value={selectedDashboardStudent}
                      onChange={(e) => setSelectedDashboardStudent(e.target.value)}
                      className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-emerald-500"
                    >
                      <option value="all">All Students</option>
                      {students.map(s => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                
                <div className="text-xs text-zinc-500 font-medium">
                  Showing data for {selectedDashboardStudent === 'all' ? 'entire class' : students.find(s => s.id === selectedDashboardStudent)?.name}
                </div>
              </div>

              {/* Stats Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  <StatCard 
                    label="Average Focus" 
                    value={`${Math.round(
                      (selectedDashboardStudent === 'all' 
                        ? records 
                        : records.filter(r => r.studentId === selectedDashboardStudent)
                      ).reduce((acc, r) => acc + r.focusScore, 0) / 
                      ((selectedDashboardStudent === 'all' ? records : records.filter(r => r.studentId === selectedDashboardStudent)).length || 1)
                    )}%`} 
                    trend={12} 
                    icon={BrainCircuit} 
                    color="bg-emerald-500" 
                  />
                  <StatCard 
                    label="Total Students" 
                    value={students.length.toString()} 
                    icon={Users} 
                    color="bg-blue-500" 
                  />
                  <StatCard 
                    label="Avg Attendance" 
                    value={`${Math.round(
                      sessions.reduce((acc, s) => acc + Object.values(s.attendance || {}).filter(v => v === 'Present').length, 0) / 
                      (sessions.length * students.length || 1) * 100
                    )}%`} 
                    icon={CheckCircle2} 
                    color="bg-amber-500" 
                  />
                  <StatCard 
                    label="Recent Alerts" 
                    value={(selectedDashboardStudent === 'all' 
                      ? records 
                      : records.filter(r => r.studentId === selectedDashboardStudent)
                    ).filter(r => r.state !== 'Focused').length.toString()} 
                    trend={-5} 
                    icon={AlertCircle} 
                    color="bg-rose-500" 
                  />
                </div>

                {/* Charts */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  <div className="lg:col-span-2 bg-zinc-900/50 border border-zinc-800 p-8 rounded-3xl">
                    <div className="flex justify-between items-center mb-6">
                      <h3 className="text-lg font-bold">Attention Timeline</h3>
                      <div className="flex gap-2">
                        <div className="flex items-center gap-1">
                          <div className="w-3 h-3 bg-emerald-500 rounded-full" />
                          <span className="text-[10px] text-zinc-500">Focus</span>
                        </div>
                      </div>
                    </div>
                    <div className="h-[300px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={(selectedDashboardStudent === 'all' ? records : records.filter(r => r.studentId === selectedDashboardStudent)).slice().reverse()}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                          <XAxis dataKey="timestamp" hide />
                          <YAxis stroke="#71717a" fontSize={12} domain={[0, 100]} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '12px' }}
                            itemStyle={{ color: '#10b981' }}
                            labelFormatter={(label) => new Date(label).toLocaleTimeString()}
                          />
                          <Line 
                            type="monotone" 
                            dataKey="focusScore" 
                            stroke="#10b981" 
                            strokeWidth={3} 
                            dot={{ r: 4, fill: '#10b981', strokeWidth: 0 }} 
                            activeDot={{ r: 6, strokeWidth: 0 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-zinc-900/50 border border-zinc-800 p-8 rounded-3xl">
                    <h3 className="text-lg font-bold mb-6">Mood Distribution</h3>
                    <div className="h-[300px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={[
                              { name: 'Happy', value: (selectedDashboardStudent === 'all' ? records : records.filter(r => r.studentId === selectedDashboardStudent)).filter(r => r.mood === 'Happy').length },
                              { name: 'Neutral', value: (selectedDashboardStudent === 'all' ? records : records.filter(r => r.studentId === selectedDashboardStudent)).filter(r => r.mood === 'Neutral').length },
                              { name: 'Stressed', value: (selectedDashboardStudent === 'all' ? records : records.filter(r => r.studentId === selectedDashboardStudent)).filter(r => r.mood === 'Stressed').length },
                              { name: 'Bored', value: (selectedDashboardStudent === 'all' ? records : records.filter(r => r.studentId === selectedDashboardStudent)).filter(r => r.mood === 'Bored').length },
                              { name: 'Curious', value: (selectedDashboardStudent === 'all' ? records : records.filter(r => r.studentId === selectedDashboardStudent)).filter(r => r.mood === 'Curious').length },
                            ].filter(d => d.value > 0)}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                          >
                            <Cell fill="#10b981" />
                            <Cell fill="#3b82f6" />
                            <Cell fill="#f43f5e" />
                            <Cell fill="#71717a" />
                            <Cell fill="#f59e0b" />
                          </Pie>
                          <Tooltip 
                            contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '12px' }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-4">
                      {['Happy', 'Neutral', 'Stressed', 'Bored', 'Curious'].map(mood => {
                        const count = (selectedDashboardStudent === 'all' ? records : records.filter(r => r.studentId === selectedDashboardStudent)).filter(r => r.mood === mood).length;
                        if (count === 0) return null;
                        return (
                          <div key={mood} className="flex items-center gap-2 bg-zinc-800/50 px-3 py-1.5 rounded-lg border border-zinc-700/50">
                            {getMoodIcon(mood)}
                            <span className="text-[10px] font-bold text-zinc-300">{mood} ({count})</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Student List Elaboration */}
                <div className="bg-zinc-900/50 border border-zinc-800 p-8 rounded-3xl">
                  <div className="flex justify-between items-center mb-8">
                    <h3 className="text-xl font-bold flex items-center gap-2">
                      <Users className="text-blue-400" />
                      Student Performance Overview
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {students.map(student => {
                      const studentRecords = records.filter(r => r.studentId === student.id);
                      const avgFocus = Math.round(studentRecords.reduce((acc, r) => acc + r.focusScore, 0) / (studentRecords.length || 1));
                      const lastMood = studentRecords[0]?.mood || 'Neutral';
                      
                      return (
                        <motion.div 
                          key={student.id}
                          whileHover={{ y: -5, scale: 1.02 }}
                          onClick={() => setViewingStudentDetails(student)}
                          className="bg-zinc-800/30 border border-zinc-800 p-6 rounded-[2rem] cursor-pointer hover:border-emerald-500/50 transition-all group"
                        >
                          <div className="flex items-center gap-4 mb-4">
                            <div className="w-12 h-12 bg-zinc-800 rounded-2xl flex items-center justify-center text-lg font-bold group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                              {student.name.charAt(0)}
                            </div>
                            <div>
                              <div className="font-bold text-white">{student.name}</div>
                              <div className="text-xs text-zinc-500">{student.email || 'No email'}</div>
                            </div>
                          </div>
                          
                          <div className="flex justify-between items-end">
                            <div>
                              <div className="text-[10px] text-zinc-500 uppercase font-bold tracking-widest mb-1">Avg Focus</div>
                              <div className="text-2xl font-bold text-emerald-400">
                                {avgFocus}%
                                {studentRecords.length > 1 && (
                                  <span className={cn(
                                    "ml-2 text-xs",
                                    studentRecords[0].focusScore >= studentRecords[1].focusScore ? "text-emerald-400" : "text-rose-400"
                                  )}>
                                    {studentRecords[0].focusScore >= studentRecords[1].focusScore ? '↑' : '↓'}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[10px] text-zinc-500 uppercase font-bold tracking-widest mb-1">Current Mood</div>
                              <div className="flex items-center gap-1 text-sm font-bold text-white">
                                {getMoodIcon(lastMood)}
                                {lastMood}
                              </div>
                            </div>
                          </div>
                          
                          <div className="mt-4 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                            <motion.div 
                              initial={{ width: 0 }}
                              animate={{ width: `${avgFocus}%` }}
                              className="h-full bg-emerald-500"
                            />
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>

                {/* Emotional Analysis Summary & Recent Activity */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  <div className="bg-zinc-900/50 border border-zinc-800 p-8 rounded-3xl">
                    <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
                      <Smile className="text-amber-400" />
                      Class Emotional Pulse
                    </h3>
                    <div className="space-y-4">
                      {['Happy', 'Neutral', 'Stressed', 'Bored', 'Curious'].map(mood => {
                        const count = (selectedDashboardStudent === 'all' ? records : records.filter(r => r.studentId === selectedDashboardStudent)).filter(r => r.mood === mood).length;
                        const total = (selectedDashboardStudent === 'all' ? records : records.filter(r => r.studentId === selectedDashboardStudent)).length || 1;
                        const percentage = Math.round((count / total) * 100);
                        
                        return (
                          <div key={mood} className="space-y-2">
                            <div className="flex justify-between items-center text-xs font-bold uppercase tracking-widest">
                              <div className="flex items-center gap-2">
                                {getMoodIcon(mood)}
                                <span className="text-zinc-300">{mood}</span>
                              </div>
                              <span className="text-zinc-500">{percentage}%</span>
                            </div>
                            <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${percentage}%` }}
                                className={cn(
                                  "h-full rounded-full",
                                  mood === 'Happy' ? "bg-emerald-500" :
                                  mood === 'Neutral' ? "bg-blue-500" :
                                  mood === 'Stressed' ? "bg-rose-500" :
                                  mood === 'Bored' ? "bg-zinc-500" : "bg-amber-500"
                                )}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="bg-zinc-900/50 border border-zinc-800 p-8 rounded-3xl">
                    <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
                      <History className="text-blue-400" />
                      Recent Activity
                    </h3>
                    <div className="space-y-4 max-h-[300px] overflow-y-auto custom-scrollbar pr-2">
                      {records.slice(0, 10).map((record, idx) => (
                        <motion.div 
                          key={record.id}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.05 }}
                          className="flex items-center justify-between p-4 bg-zinc-800/30 rounded-2xl border border-zinc-800 hover:border-zinc-700 transition-colors"
                        >
                          <div className="flex items-center gap-4">
                            <div className={cn(
                              "w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white",
                              record.state === 'Focused' ? "bg-emerald-500/20 text-emerald-400" : "bg-rose-500/20 text-rose-400"
                            )}>
                              {students.find(s => s.id === record.studentId)?.name.charAt(0) || '?'}
                            </div>
                            <div>
                              <div className="text-sm font-bold text-white">
                                {students.find(s => s.id === record.studentId)?.name || 'Unknown Student'}
                              </div>
                              <div className="text-[10px] text-zinc-500 uppercase font-bold tracking-widest">
                                {record.state} • {new Date(record.timestamp).toLocaleTimeString()}
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-sm font-bold text-emerald-400">{record.focusScore}%</div>
                            <div className="text-[10px] text-zinc-500">{record.mood}</div>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                </div>

                {viewMode === 'detailed' && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="bg-zinc-900/50 border border-zinc-800 p-8 rounded-3xl"
                  >
                    <h3 className="text-lg font-bold mb-6">Student Focus Breakdown</h3>
                    <div className="space-y-4">
                      {students.map(student => {
                        const studentRecords = records.filter(r => r.studentId === student.id);
                        const avgFocus = Math.round(studentRecords.reduce((acc, r) => acc + r.focusScore, 0) / (studentRecords.length || 1));
                        return (
                          <div key={student.id} className="flex items-center gap-6 p-4 bg-zinc-800/30 rounded-2xl border border-zinc-700/50 hover:bg-zinc-800/50 transition-all cursor-pointer" onClick={() => setViewingStudentDetails(student)}>
                            <div className="w-12 h-12 bg-zinc-800 rounded-xl flex items-center justify-center text-lg font-bold text-emerald-400">
                              {student.name.charAt(0)}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex justify-between items-center mb-2">
                                <h4 className="font-bold text-white truncate">{student.name}</h4>
                                <span className={cn(
                                  "text-xs font-bold",
                                  avgFocus > 70 ? "text-emerald-400" : avgFocus > 40 ? "text-amber-400" : "text-rose-400"
                                )}>
                                  {avgFocus}% Focus
                                </span>
                              </div>
                              <div className="w-full bg-zinc-700 h-2 rounded-full overflow-hidden">
                                <motion.div 
                                  initial={{ width: 0 }}
                                  animate={{ width: `${avgFocus}%` }}
                                  className={cn(
                                    "h-full rounded-full",
                                    avgFocus > 70 ? "bg-emerald-500" : avgFocus > 40 ? "bg-amber-500" : "bg-rose-500"
                                  )}
                                />
                              </div>
                            </div>
                            <ChevronRight size={20} className="text-zinc-600" />
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
            </motion.div>
          )}

          {activeTab === 'live' && (
            <motion.div 
              key="live"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-8"
            >
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-3xl">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex-1">
                      <label className="text-sm font-bold text-zinc-400 uppercase tracking-widest block mb-2">Target Student</label>
                      <div className="flex items-center gap-2">
                        <Users size={16} className="text-zinc-500" />
                        <select 
                          value={selectedStudentId}
                          onChange={(e) => setSelectedStudentId(e.target.value)}
                          className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-emerald-500 w-full md:w-64"
                        >
                          {students.map(s => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex-1">
                      <div className="flex justify-between items-center mb-2">
                        <label className="text-sm font-bold text-zinc-400 uppercase tracking-widest block">Analysis Frequency</label>
                        <div className="flex items-center gap-2 bg-zinc-800/50 p-1 rounded-lg border border-zinc-700/50">
                          <button 
                            onClick={() => setIsAnalysisPaused(!isAnalysisPaused)}
                            className={cn(
                              "px-3 py-1 rounded-md text-[10px] font-bold transition-all",
                              !isAnalysisPaused ? "bg-emerald-500 text-white" : "bg-zinc-700 text-zinc-400"
                            )}
                          >
                            {isAnalysisPaused ? 'Paused' : 'Active'}
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <input 
                          type="range" 
                          min="5000" 
                          max="60000" 
                          step="5000"
                          value={analysisInterval}
                          onChange={(e) => setAnalysisInterval(parseInt(e.target.value))}
                          className="flex-1 accent-emerald-500"
                        />
                        <span className="text-xs font-mono text-zinc-400 w-12">{analysisInterval / 1000}s</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="relative aspect-video bg-zinc-900 rounded-3xl overflow-hidden border border-zinc-800 group">
                  <video 
                    ref={videoRef} 
                    autoPlay 
                    muted 
                    playsInline 
                    className="w-full h-full object-cover"
                  />
                  <canvas ref={canvasRef} className="hidden" />
                  
                  {!isRecording && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm">
                      <div className="text-center">
                        <Camera size={48} className="text-zinc-600 mx-auto mb-4" />
                        <p className="text-zinc-400">Camera feed is inactive</p>
                        <button 
                          onClick={() => startSession()}
                          className="mt-4 text-emerald-400 font-medium hover:underline"
                        >
                          Start session to enable monitoring
                        </button>
                      </div>
                    </div>
                  )}

                  {isRecording && (
                    <div className="absolute top-6 left-6 flex items-center gap-4">
                      <div className="flex items-center gap-2 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10">
                        <div className="w-2 h-2 bg-rose-500 rounded-full animate-pulse" />
                        <span className="text-xs font-bold uppercase tracking-wider">Live</span>
                      </div>
                      {isAnalyzing && (
                        <div className="flex items-center gap-2 bg-emerald-500/20 backdrop-blur-md px-3 py-1.5 rounded-full border border-emerald-500/20">
                          <BrainCircuit size={12} className="text-emerald-400 animate-spin" />
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">AI Analyzing...</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="bg-zinc-900/50 border border-zinc-800 p-8 rounded-3xl">
                  {isQuotaExceeded && (
                    <motion.div 
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mb-6 p-4 bg-rose-500/10 border border-rose-500/20 rounded-2xl flex items-center gap-4"
                    >
                      <div className="bg-rose-500/20 p-2 rounded-xl">
                        <AlertCircle className="text-rose-400" size={20} />
                      </div>
                      <div className="flex-1">
                        <h4 className="text-sm font-bold text-rose-400">AI Quota Exceeded</h4>
                        <p className="text-xs text-rose-400/70">The free Gemini API limit has been reached. Analysis is paused and will automatically resume in 60 seconds.</p>
                      </div>
                      <button 
                        onClick={retryAnalysis}
                        disabled={isAnalyzing}
                        className="px-4 py-2 bg-rose-500 text-white text-xs font-bold rounded-xl hover:bg-rose-600 transition-colors disabled:opacity-50"
                      >
                        Retry Now
                      </button>
                    </motion.div>
                  )}
                  <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold flex items-center gap-2">
                      <BrainCircuit className="text-emerald-400" />
                      Real-time AI Insights
                    </h3>
                    <div className="flex items-center gap-4">
                      <div className="text-[10px] text-zinc-500 font-mono uppercase tracking-widest">
                        Status: {analysisStatus}
                      </div>
                      <button 
                        onClick={captureAndAnalyze}
                        disabled={isAnalyzing || !isRecording}
                        className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors disabled:opacity-50"
                        title="Force AI Analysis"
                      >
                        <BrainCircuit size={16} className={cn(isAnalyzing && "animate-spin")} />
                      </button>
                    </div>
                  </div>
                  {lastAnalysis ? (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div className="space-y-1">
                        <div className="text-xs text-zinc-500 uppercase font-bold tracking-widest">Current State</div>
                        <div className={cn(
                          "text-2xl font-bold",
                          lastAnalysis.state === 'Focused' ? "text-emerald-400" : "text-rose-400"
                        )}>
                          {lastAnalysis.state}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-xs text-zinc-500 uppercase font-bold tracking-widest">Mood</div>
                        <div className="text-2xl font-bold text-white flex items-center gap-2">
                          {getMoodIcon(lastAnalysis.mood)}
                          {lastAnalysis.mood}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-xs text-zinc-500 uppercase font-bold tracking-widest">Focus Score</div>
                        <div className="text-2xl font-bold text-white">{lastAnalysis.score}%</div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-xs text-zinc-500 uppercase font-bold tracking-widest">AI Reasoning</div>
                        <div className="text-sm text-zinc-300 italic">"{lastAnalysis.reason}"</div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-zinc-500 italic">Waiting for analysis data...</p>
                  )}
                </div>
              </div>

              <div className="space-y-6">
                <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-3xl">
                  <h3 className="text-lg font-bold mb-6 flex items-center justify-between">
                    Attendance
                    <span className="text-xs font-normal text-zinc-500">
                      {Object.values(currentSession?.attendance || {}).filter(v => v === 'Present').length} / {students.length}
                    </span>
                  </h3>
                  <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                    {students.map(student => {
                      const status = currentSession?.attendance?.[student.id] || 'Present';
                      return (
                        <div key={student.id} className="flex items-center justify-between p-3 bg-zinc-800/30 rounded-2xl border border-zinc-800/50">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-zinc-400">
                              {student.name.charAt(0)}
                            </div>
                            <span className="text-sm font-medium text-white truncate max-w-[100px]">{student.name}</span>
                          </div>
                          <div className={cn(
                            "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider",
                            status === 'Present' ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"
                          )}>
                            {status}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-3xl h-full">
                  <h3 className="text-lg font-bold mb-6">Recent Activity</h3>
                  <div className="space-y-4 overflow-y-auto max-h-[600px] pr-2 custom-scrollbar">
                    {records.map((record, i) => (
                      <div key={i} className="flex items-start gap-4 p-4 bg-zinc-800/30 rounded-2xl border border-zinc-700/50">
                        <div className={cn(
                          "p-2 rounded-lg shrink-0",
                          record.state === 'Focused' ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"
                        )}>
                          {record.state === 'Focused' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-start">
                            <span className="text-sm font-bold text-white">{record.state}</span>
                            <span className="text-[10px] text-zinc-500">{new Date(record.timestamp).toLocaleTimeString()}</span>
                          </div>
                          <p className="text-xs text-zinc-500 mt-1 truncate">Score: {record.focusScore}%</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'sessions' && (
            <motion.div 
              key="sessions"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="bg-zinc-900/50 border border-zinc-800 rounded-3xl overflow-hidden"
            >
              <table className="w-full text-left">
                <thead className="bg-zinc-800/50 border-bottom border-zinc-800">
                  <tr>
                    <th className="px-8 py-4 text-xs font-bold text-zinc-500 uppercase tracking-widest">Session ID</th>
                    <th className="px-8 py-4 text-xs font-bold text-zinc-500 uppercase tracking-widest">Class</th>
                    <th className="px-8 py-4 text-xs font-bold text-zinc-500 uppercase tracking-widest">Start Time</th>
                    <th className="px-8 py-4 text-xs font-bold text-zinc-500 uppercase tracking-widest">Attendance</th>
                    <th className="px-8 py-4 text-xs font-bold text-zinc-500 uppercase tracking-widest">Status</th>
                    <th className="px-8 py-4 text-xs font-bold text-zinc-500 uppercase tracking-widest text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800">
                  {sessions.map((session) => (
                    <tr key={session.id} className="hover:bg-zinc-800/30 transition-colors cursor-pointer">
                      <td className="px-8 py-6 font-mono text-sm text-zinc-300">#{session.id.slice(-6)}</td>
                      <td className="px-8 py-6 font-semibold text-white">{session.classId}</td>
                      <td className="px-8 py-6 text-sm text-zinc-400">{new Date(session.startTime).toLocaleString()}</td>
                      <td className="px-8 py-6">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {Object.values(session.attendance || {}).filter(v => v === 'Present').length} / {students.length}
                          </span>
                          <div className="w-16 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                            <div 
                              className="h-full bg-blue-500" 
                              style={{ width: `${(Object.values(session.attendance || {}).filter(v => v === 'Present').length / (students.length || 1)) * 100}%` }} 
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <span className={cn(
                          "text-xs font-medium px-2 py-1 rounded-full border",
                          session.status === 'active' ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : "bg-zinc-500/10 text-zinc-400 border-zinc-500/20"
                        )}>
                          {session.status}
                        </span>
                      </td>
                      <td className="px-8 py-6">
                        <div className="flex items-center gap-3">
                          <button className="text-zinc-500 hover:text-white transition-colors">
                            <ChevronRight size={20} />
                          </button>
                          {userRole === 'Admin' && (
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteSession(session.id);
                              }}
                              className="text-zinc-500 hover:text-rose-400 transition-colors"
                            >
                              <MoreVertical size={20} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </motion.div>
          )}

          {activeTab === 'productivity' && (
            <ProductivityHub 
              students={students} 
              records={records} 
              sessions={sessions} 
            />
          )}

          {activeTab === 'students' && (
            <motion.div 
              key="students"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="space-y-8"
            >
              <div className="bg-zinc-900/50 border border-zinc-800 p-8 rounded-3xl">
                <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
                  <UserPlus className="text-emerald-400" />
                  Add New Student
                </h3>
                <form onSubmit={addStudent} className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <input 
                    type="text" 
                    placeholder="Student Name"
                    value={newStudentName}
                    onChange={(e) => setNewStudentName(e.target.value)}
                    className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500"
                  />
                  <input 
                    type="email" 
                    placeholder="Email Address"
                    value={newStudentEmail}
                    onChange={(e) => setNewStudentEmail(e.target.value)}
                    className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500"
                  />
                  <button 
                    type="submit"
                    className="bg-emerald-500 text-white font-bold rounded-xl hover:bg-emerald-600 transition-colors"
                  >
                    Add Student
                  </button>
                </form>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {students.map(student => (
                  <motion.div 
                    key={student.id} 
                    whileHover={{ y: -5 }}
                    onClick={() => setViewingStudentDetails(student)}
                    className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-3xl flex items-center gap-4 cursor-pointer hover:border-emerald-500/30 transition-all"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-zinc-800 flex items-center justify-center text-xl font-bold text-emerald-400">
                      {student.name.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-bold text-white truncate">{student.name}</h4>
                      <p className="text-sm text-zinc-500 truncate">{student.email}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">Active</span>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <AnimatePresence>
        {viewingStudentDetails && (
          <StudentDetailsModal 
            student={viewingStudentDetails} 
            records={records} 
            onClose={() => setViewingStudentDetails(null)} 
          />
        )}
        {sessionSummary && (
          <SessionSummaryModal 
            summary={sessionSummary} 
            onClose={() => setSessionSummary(null)} 
          />
        )}
        {showAttendanceModal && (
          <AttendanceModal 
            students={students}
            onStart={(attendance) => startSession(attendance)}
            onClose={() => setShowAttendanceModal(false)}
          />
        )}
      </AnimatePresence>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #27272a;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #3f3f46;
        }
      `}</style>
    </div>
      <ChatBot 
        mode={chatMode} 
        userName={currentUser.displayName || "User"} 
        isOpen={isChatOpen} 
        onClose={() => setIsChatOpen(false)} 
      />
    </ErrorBoundary>
  );
}
