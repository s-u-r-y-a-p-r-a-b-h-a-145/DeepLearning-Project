import React, { useState, useRef, useEffect } from 'react';
import { Send, Bot, User, X, Sparkles, MessageSquare, ShieldCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ChatMessage } from '../types';
import { getAIChatResponse } from '../services/aiService';
import { cn } from '../lib/utils';

interface ChatBotProps {
  mode: 'student' | 'teacher';
  userName: string;
  isOpen: boolean;
  onClose: () => void;
}

export const ChatBot: React.FC<ChatBotProps> = ({ mode, userName, isOpen, onClose }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      role: 'user',
      parts: [{ text: input }]
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    const systemInstruction = mode === 'student' 
      ? `You are an AI Learning Assistant for students at EduFocus. 
         Help the student (${userName}) clarify concepts, explain classroom topics, and stay motivated. 
         Be encouraging, academic yet accessible. If you don't know something specific to their class, ask them to consult their teacher.`
      : `You are an AI Teaching Assistant for staff at EduFocus. 
         Help the teacher (${userName}) analyze classroom data, suggest pedagogical improvements, and handle administrative queries. 
         You have access to highly sensitive context about student engagement and mood logs. Be professional, data-driven, and supportive.`;

    const responseText = await getAIChatResponse([...messages, userMessage], systemInstruction);
    
    setMessages(prev => [...prev, {
      role: 'model',
      parts: [{ text: responseText }]
    }]);
    setIsLoading(false);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: 100, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 100, scale: 0.95 }}
          className="fixed bottom-6 right-6 w-96 max-w-[calc(100vw-3rem)] h-[600px] max-h-[calc(100vh-6rem)] bg-zinc-900 border border-zinc-800 rounded-3xl shadow-2xl flex flex-col z-50 overflow-hidden"
        >
          {/* Header */}
          <div className={cn(
            "p-5 flex items-center justify-between border-b border-zinc-800",
            mode === 'teacher' ? "bg-amber-500/10" : "bg-emerald-500/10"
          )}>
            <div className="flex items-center gap-3">
              <div className={cn(
                "p-2 rounded-xl",
                mode === 'teacher' ? "bg-amber-500/20 text-amber-400" : "bg-emerald-500/20 text-emerald-400"
              )}>
                {mode === 'teacher' ? <ShieldCheck size={20} /> : <MessageSquare size={20} />}
              </div>
              <div>
                <h3 className="font-bold text-white text-sm">
                  {mode === 'teacher' ? "Staff AI Assistant" : "Learning Lab Bot"}
                </h3>
                <p className="text-zinc-500 text-[10px] uppercase tracking-widest font-bold">
                  {mode === 'teacher' ? "Secured for Staff" : "Student Clarifications"}
                </p>
              </div>
            </div>
            <button 
              onClick={onClose}
              className="p-2 hover:bg-zinc-800 rounded-xl text-zinc-500 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Messages */}
          <div 
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar"
          >
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full text-center p-6">
                <Sparkles size={32} className="text-zinc-700 mb-4" />
                <p className="text-zinc-400 text-sm font-medium">
                  {mode === 'student' 
                    ? `Hi ${userName}! Need help with today's lesson? Type your questions below.` 
                    : `Welcome back, ${userName}. How can I assist with your class monitoring data today?`}
                </p>
              </div>
            )}
            {messages.map((msg, idx) => (
              <div 
                key={idx}
                className={cn(
                  "flex gap-3 max-w-[85%]",
                  msg.role === 'user' ? "ml-auto flex-row-reverse" : "mr-auto"
                )}
              >
                <div className={cn(
                  "w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center border",
                  msg.role === 'user' ? "bg-zinc-800 border-zinc-700" : "bg-emerald-500/10 border-emerald-500/20"
                )}>
                  {msg.role === 'user' ? <User size={14} /> : <Bot size={14} className="text-emerald-400" />}
                </div>
                <div className={cn(
                  "p-3 rounded-2xl text-sm leading-relaxed",
                  msg.role === 'user' 
                    ? "bg-zinc-100 text-black rounded-tr-none" 
                    : "bg-zinc-800 text-zinc-300 rounded-tl-none border border-zinc-700"
                )}>
                  {msg.parts[0].text}
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                  <Bot size={14} className="text-emerald-400 animate-pulse" />
                </div>
                <div className="bg-zinc-800 border border-zinc-700 p-3 rounded-2xl rounded-tl-none flex items-center gap-1">
                  <div className="w-1.5 h-1.5 bg-zinc-500 rounded-full animate-bounce [animation-delay:-0.3s]" />
                  <div className="w-1.5 h-1.5 bg-zinc-500 rounded-full animate-bounce [animation-delay:-0.15s]" />
                  <div className="w-1.5 h-1.5 bg-zinc-500 rounded-full animate-bounce" />
                </div>
              </div>
            )}
          </div>

          {/* Form */}
          <div className="p-4 border-t border-zinc-800 bg-zinc-900/50">
            <div className="relative">
              <input 
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder="Ask me anything..."
                className="w-full bg-zinc-800 border border-zinc-700 rounded-2xl py-3 pl-4 pr-12 text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all"
              />
              <button 
                onClick={handleSend}
                disabled={!input.trim() || isLoading}
                className="absolute right-2 top-1.5 p-2 bg-emerald-500 text-white rounded-xl hover:bg-emerald-600 disabled:opacity-50 disabled:hover:bg-emerald-500 transition-all"
              >
                <Send size={16} />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
