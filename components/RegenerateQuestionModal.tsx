'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  RefreshCw,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { getSavedGeminiKey, saveGeminiKey } from '@/lib/geminiClientKey';
import { analyzeQuestionEditVisualIntent } from '@/lib/questionContent';
import type { QuestionPart, TeacherSession } from '@/lib/types';

export type RegenerateOptionMode = 'keep_type_new_numbers' | 'custom_description';

interface RegenerateQuestionModalProps {
  isOpen: boolean;
  part: QuestionPart | null;
  questionNumber: number;
  points: number;
  currentPrompt: string;
  teacherSession: TeacherSession | null;
  onClose: () => void;
  onSubmit: (options: {
    mode: RegenerateOptionMode;
    customInstruction?: string;
    apiKey?: string;
  }) => void;
}

const PART_TYPE_LABEL: Record<QuestionPart, string> = {
  multiple_choice: 'Phần I · Trắc nghiệm 4 lựa chọn',
  true_false: 'Phần II · Trắc nghiệm Đúng / Sai',
  short_answer: 'Phần III · Trả lời ngắn',
  essay: 'Phần IV · Tự luận',
};

const QUICK_CUSTOM_PROMPTS = [
  'Vẽ thêm hình minh họa đẹp có màu sắc hài hòa cho câu này (giữ nguyên nội dung)',
  'Đổi sang câu tính phương sai của mẫu số liệu ghép nhóm có 5 nhóm',
  'Chuyển sang bài toán thực tế về cầu vòm parabol có vẽ hình minh họa màu sắc đẹp',
  'Đổi sang câu lý thuyết về tứ phân vị của mẫu số liệu ghép nhóm',
];

export function RegenerateQuestionModal({
  isOpen,
  part,
  questionNumber,
  points,
  currentPrompt,
  teacherSession,
  onClose,
  onSubmit,
}: RegenerateQuestionModalProps) {
  const [customInstruction, setCustomInstruction] = useState('');
  const [clientGeminiKey, setClientGeminiKey] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCustomInstruction('');
    setFormError(null);
    setClientGeminiKey(getSavedGeminiKey(teacherSession?.teacherId));
  }, [isOpen, part, questionNumber, teacherSession?.teacherId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !part) {
    return null;
  }

  const requiresTeacherKey = teacherSession?.role === 'teacher' && !clientGeminiKey.trim();

  const validateAndDispatch = (mode: RegenerateOptionMode) => {
    const trimmedKey = clientGeminiKey.trim();
    if (trimmedKey) {
      saveGeminiKey(trimmedKey, teacherSession?.teacherId);
    }

    if (teacherSession?.role === 'teacher' && !trimmedKey) {
      setFormError(
        'Tài khoản đồng nghiệp cần nhập khóa Gemini API Key cá nhân (Google AI Studio) trước khi đổi câu hỏi.'
      );
      return;
    }

    if (mode === 'custom_description' && !customInstruction.trim()) {
      setFormError('Vui lòng nhập mô tả yêu cầu cho câu hỏi thay thế.');
      return;
    }

    setFormError(null);
    onSubmit({
      mode,
      customInstruction: mode === 'custom_description' ? customInstruction.trim() : undefined,
      apiKey: trimmedKey || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="regenerate-question-modal-title"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-indigo-700">
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5">
                <Wand2 className="h-3 w-3" />
                <span>{PART_TYPE_LABEL[part]}</span>
              </span>
              <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-slate-700">
                Câu {questionNumber} · Giữ nguyên {points} đ
              </span>
            </div>
            <h3
              id="regenerate-question-modal-title"
              className="text-base font-bold text-slate-900"
            >
              Chọn cách đổi Câu {questionNumber} bằng AI
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            title="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Tóm tắt câu hiện tại */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Câu hiện tại: </span>
            <span className="line-clamp-2">{currentPrompt || '(Chưa có nội dung)'}</span>
          </div>

          {/* Ô nhập Gemini Key cá nhân nếu tài khoản đồng nghiệp chưa có */}
          {requiresTeacherKey && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-950">
                <KeyRound className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                <span>Gemini API Key cá nhân (@{teacherSession.username})</span>
              </div>
              <input
                type="password"
                value={clientGeminiKey}
                onChange={(e) => setClientGeminiKey(e.target.value)}
                placeholder="Dán khóa AIzaSy... hoặc AQ.... từ Google AI Studio"
                className="w-full rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          {/* Tùy chọn 1: 1 chạm đổi số liệu */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2.5">
            <div>
              <p className="text-xs font-bold text-indigo-950">
                Tùy chọn 1: Tạo lại câu mới khớp đặc tả &amp; mức độ (Tạo → Giải → Kiểm chứng độc lập)
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                AI tự động biên soạn lại câu hỏi mới có số liệu hợp lý thực tế, viết lời giải chi tiết từng bước và giải lại độc lập không nhìn đáp án cũ để kiểm chứng tính đúng lẫn mức độ.
              </p>
            </div>
            <button
              type="button"
              onClick={() => validateAndDispatch('keep_type_new_numbers')}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Tạo lại &amp; Kiểm chứng câu này</span>
            </button>
          </div>

          {/* Tùy chọn 2: Đổi câu theo mô tả của giáo viên */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              validateAndDispatch('custom_description');
            }}
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 shadow-sm"
          >
            <div>
              <label
                htmlFor="custom-regenerate-prompt"
                className="block text-xs font-bold text-slate-900"
              >
                Tùy chọn 2: Đổi câu theo mô tả của giáo viên
              </label>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Nhập yêu cầu cụ thể về chuyên đề, bối cảnh thực tế hoặc mức độ mong muốn (vẫn giữ đúng loại câu &amp; {points} đ).
              </p>
            </div>

            <textarea
              id="custom-regenerate-prompt"
              rows={3}
              value={customInstruction}
              onChange={(e) => {
                setCustomInstruction(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder='VD: "Đổi sang câu tính phương sai của mẫu số liệu ghép nhóm có 5 nhóm" hoặc "Chuyển sang bài toán thực tế về lãi suất ngân hàng mức độ vận dụng"...'
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
            />

            <div className="flex flex-wrap gap-1.5">
              {QUICK_CUSTOM_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setCustomInstruction(sample);
                    if (formError) setFormError(null);
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                >
                  + {sample}
                </button>
              ))}
            </div>

            {(() => {
              const isPureIllustrationOnly =
                analyzeQuestionEditVisualIntent(customInstruction).keepContentAddOrBeautifyFigure;
              return (
                <>
                  {isPureIllustrationOnly && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-[11px] font-medium leading-relaxed text-emerald-800">
                      Chế độ chỉ vẽ hình minh họa: Giữ nguyên 100% nội dung đề bài &amp; đáp án hiện tại, không tạo hoặc giải lại đề.
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={!customInstruction.trim()}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm disabled:opacity-45 transition-colors ${
                      isPureIllustrationOnly
                        ? 'bg-emerald-700 hover:bg-emerald-600'
                        : 'bg-slate-900 hover:bg-slate-800'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {isPureIllustrationOnly ? 'Vẽ hình minh họa cho câu này' : 'Tạo câu thay thế'}
                    </span>
                  </button>
                </>
              );
            })()}
          </form>

          {formError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800">
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
