import React, { useState, useEffect } from 'react';
import { 
  TrendingUp, TrendingDown, Clock, Activity, Target, 
  Brain, AlertTriangle, CheckCircle2, ChevronRight, 
  Sparkles, Calendar, User as UserIcon
} from 'lucide-react';
import { motion } from 'motion/react';
import { Student, AttentionRecord, Session } from '../types';
import { generateProductivityInsights } from '../services/aiService';
import { cn } from '../lib/utils';
import { 
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, 
  CartesianGrid, Tooltip, BarChart, Bar, Cell 
} from 'recharts';

interface ProductivityHubProps {
  students: Student[];
  records: AttentionRecord[];
  sessions: Session[];
}

export const ProductivityHub: React.FC<ProductivityHubProps> = ({ students, records, sessions }) => {
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [insights, setInsights] = useState<{
    score: number;
    behaviors: string[];
    improvements: string[];
    summary: string;
  } | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  // Derive stats for a specific student
  const getStudentStats = (studentId: string) => {
    const studentRecords = records.filter(r => r.studentId === studentId);
    const studentSessions = sessions.filter(s => s.attendance?.[studentId] === 'Present');
    
    // Screen time = sum of time intervals (assuming fixed interval for demo)
    // In a real app we'd map timestamps or durations
    const screenTimeMinutes = studentRecords.length; // 1 record = 1 interval (e.g. 1 min)
    const avgFocus = studentRecords.length > 0 
      ? Math.round(studentRecords.reduce((acc, r) => acc + r.focusScore, 0) / studentRecords.length)
      : 0;
    
    return {
      screenTimeMinutes,
      avgFocus,
      sessionCount: studentSessions.length,
      records: studentRecords
    };
  };

  useEffect(() => {
    if (selectedStudent) {
      handleGenerateInsights(selectedStudent);
    }
  }, [selectedStudent]);

  const handleGenerateInsights = async (student: Student) => {
    setIsGenerating(true);
    setInsights(null);
    const stats = getStudentStats(student.id);
    try {
      const result = await generateProductivityInsights(
        student.name, 
        stats.records, 
        stats.sessionCount
      );
      setInsights(result);
    } catch (error) {
      console.error(error);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-8 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="text-4xl font-bold text-white mb-2 tracking-tight">Productivity Analysis</h1>
          <p className="text-zinc-500">Deep-dive into student engagement behaviors and growth potential.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Student List Sidebar */}
        <div className="lg:col-span-1 space-y-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6">
            <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-6 border-b border-zinc-800 pb-4 flex items-center gap-2">
              <UserIcon size={14} />
              Class Roster
            </h3>
            <div className="space-y-2 max-h-[600px] overflow-y-auto custom-scrollbar pr-2">
              {students.map(student => {
                const stats = getStudentStats(student.id);
                return (
                  <button
                    key={student.id}
                    onClick={() => setSelectedStudent(student)}
                    className={cn(
                      "w-full flex items-center justify-between p-3 rounded-2xl transition-all border",
                      selectedStudent?.id === student.id 
                        ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" 
                        : "bg-transparent border-transparent text-zinc-400 hover:bg-zinc-800"
                    )}
                  >
                    <div className="flex items-center gap-3 truncate">
                      <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center font-bold text-xs">
                        {student.name.charAt(0)}
                      </div>
                      <span className="font-semibold text-sm truncate">{student.name}</span>
                    </div>
                    {selectedStudent?.id === student.id && <ChevronRight size={16} />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Analytics Panel */}
        <div className="lg:col-span-3 space-y-8">
          {selectedStudent ? (
            <>
              {/* Profile Header */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-[2.5rem] p-8 flex flex-col md:flex-row md:items-center justify-between gap-8">
                <div className="flex items-center gap-6">
                  <div className="w-20 h-20 rounded-3xl bg-zinc-800 border border-zinc-700 flex items-center justify-center relative overflow-hidden">
                    <span className="text-3xl font-bold text-zinc-600">{selectedStudent.name.charAt(0)}</span>
                    <div className="absolute inset-x-0 bottom-0 h-1/3 bg-emerald-500/10" />
                  </div>
                  <div>
                    <h2 className="text-3xl font-bold text-white mb-1">{selectedStudent.name}</h2>
                    <p className="text-zinc-500 flex items-center gap-2 text-sm">
                      <Calendar size={14} />
                      Last monitored: {selectedStudent.lastActive ? new Date(selectedStudent.lastActive).toLocaleDateString() : 'N/A'}
                    </p>
                  </div>
                </div>
                
                <div className="flex gap-4">
                  <div className="bg-zinc-800/50 p-4 rounded-3xl border border-zinc-800 flex flex-col items-center">
                    <span className="text-2xl font-bold text-white">{getStudentStats(selectedStudent.id).avgFocus}%</span>
                    <span className="text-[10px] text-zinc-500 uppercase font-bold tracking-tighter">Avg Focus</span>
                  </div>
                  <div className="bg-zinc-800/50 p-4 rounded-3xl border border-zinc-800 flex flex-col items-center">
                    <span className="text-2xl font-bold text-white">{getStudentStats(selectedStudent.id).screenTimeMinutes}m</span>
                    <span className="text-[10px] text-zinc-500 uppercase font-bold tracking-tighter">Monitored</span>
                  </div>
                </div>
              </div>

              {/* Insights Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* AI Productivity Score Card */}
                <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-[2.5rem] p-8 relative overflow-hidden">
                  <div className="flex items-center justify-between mb-8 relative z-10">
                    <h3 className="font-bold text-emerald-400 flex items-center gap-2">
                      <Sparkles size={20} />
                      AI Productivity Index
                    </h3>
                  </div>
                  
                  {isGenerating ? (
                    <div className="py-20 flex flex-col items-center justify-center gap-4">
                      <div className="w-12 h-12 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin" />
                      <p className="text-zinc-500 text-sm italic">Analyzing ${getStudentStats(selectedStudent.id).records.length} records...</p>
                    </div>
                  ) : insights ? (
                    <div className="space-y-6 relative z-10">
                      <div className="flex items-end gap-4">
                        <span className="text-7xl font-bold text-white tracking-tighter">{insights.score}</span>
                        <div className="flex flex-col mb-3">
                          <span className={cn(
                            "text-xs font-bold px-2 py-0.5 rounded-full",
                            insights.score > 80 ? "bg-emerald-500/20 text-emerald-400" : insights.score > 60 ? "bg-amber-500/20 text-amber-400" : "bg-rose-500/20 text-rose-400"
                          )}>
                            {insights.score > 80 ? 'Exemplary' : insights.score > 60 ? 'Optimal' : 'Intervention Recommended'}
                          </span>
                        </div>
                      </div>
                      <p className="text-zinc-400 text-sm leading-relaxed border-l-2 border-emerald-500/20 pl-4 py-2 italic font-medium">
                        "{insights.summary}"
                      </p>
                    </div>
                  ) : (
                    <div className="py-20 text-center">
                      <p className="text-zinc-600">Select a student to generate insights.</p>
                    </div>
                  )}

                  {/* Decorative background element */}
                  <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/5 rounded-full blur-[100px] -mr-32 -mt-32" />
                </div>

                {/* Behavioral Patterns */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-[2.5rem] p-8">
                  <h3 className="font-bold text-white mb-6 flex items-center gap-2">
                    <Brain size={20} className="text-zinc-400" />
                    Observed Behaviors
                  </h3>
                  <div className="space-y-4">
                    {insights?.behaviors.map((behavior, i) => (
                      <div key={i} className="flex gap-4 p-4 bg-zinc-800/50 rounded-2xl border border-zinc-800">
                        <div className="w-8 h-8 rounded-xl bg-zinc-700 flex items-center justify-center flex-shrink-0">
                          <Activity size={16} className="text-zinc-400" />
                        </div>
                        <p className="text-zinc-300 text-sm font-medium">{behavior}</p>
                      </div>
                    ))}
                    {!insights && <div className="py-12 bg-zinc-800/20 rounded-2xl border border-dashed border-zinc-700 flex items-center justify-center text-zinc-600 text-sm italic">Generate analysis to view patterns</div>}
                  </div>
                </div>
              </div>

              {/* Improvements Section */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-[2.5rem] p-8">
                <div className="flex items-center justify-between mb-8">
                  <h3 className="font-bold text-white flex items-center gap-2">
                    <TrendingUp size={20} className="text-amber-400" />
                    Growth & Improvement Strategy
                  </h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {insights?.improvements.map((tip, i) => (
                    <motion.div 
                      key={i}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.1 }}
                      className="p-6 bg-zinc-800/30 border border-amber-500/10 rounded-3xl relative group"
                    >
                      <div className="w-10 h-10 rounded-2xl bg-amber-500/10 flex items-center justify-center mb-4 text-amber-400 group-hover:scale-110 transition-transform">
                        <CheckCircle2 size={24} />
                      </div>
                      <p className="text-zinc-300 text-sm leading-relaxed font-semibold">{tip}</p>
                    </motion.div>
                  )) || (
                    [1, 2, 3].map(i => <div key={i} className="h-32 bg-zinc-800/10 rounded-3xl border border-dashed border-zinc-800" />)
                  )}
                </div>
              </div>

              {/* Focus Timeline Chart */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-[2.5rem] p-8">
                <h3 className="font-bold text-white mb-8 flex items-center gap-2">
                  <Clock size={20} className="text-zinc-400" />
                  Focus Velocity (Monitored Time)
                </h3>
                <div className="h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={getStudentStats(selectedStudent.id).records.slice(-20)}>
                      <defs>
                        <linearGradient id="colorFocus" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#27272a" />
                      <XAxis 
                        dataKey="timestamp" 
                        hide
                      />
                      <YAxis domain={[0, 100]} stroke="#52525b" fontSize={10} axisLine={false} tickLine={false} />
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#18181b', borderRadius: '16px', border: '1px solid #27272a' }}
                        itemStyle={{ color: '#10b981' }}
                      />
                      <Area 
                        type="monotone" 
                        dataKey="focusScore" 
                        stroke="#10b981" 
                        strokeWidth={3}
                        fillOpacity={1} 
                        fill="url(#colorFocus)" 
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          ) : (
            <div className="h-[800px] flex flex-col items-center justify-center bg-zinc-900/50 border border-dashed border-zinc-800 rounded-[2.5rem]">
              <div className="w-20 h-20 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-600 mb-6">
                <Target size={40} />
              </div>
              <p className="text-zinc-500 font-medium">Select a student from the roster to view their productivity profile.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
