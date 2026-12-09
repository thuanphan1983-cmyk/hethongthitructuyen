'use client';

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  FileText,
  FileUp,
  Image as ImageIcon,
  Trash2,
} from 'lucide-react';
import {
  classifyExamUploadFile,
  formatUploadFileSize,
  inspectQueuedPdfFilesMetadata,
  type QueuedExamFile,
} from '@/lib/examFileParseClient';
import { PdfPageRangeControl } from '@/components/PdfPageRangeControl';

interface ExamUploadDropzoneProps {
  files: QueuedExamFile[];
  onChangeFiles: React.Dispatch<React.SetStateAction<QueuedExamFile[]>>;
  disabled?: boolean;
  headlineText?: string;
  subNoteText?: string;
  itemTypeImageLabel?: string;
  onFilesMutated?: () => void;
}

export function ExamUploadDropzone({
  files,
  onChangeFiles,
  disabled = false,
  headlineText = 'Nhấn để chọn hoặc kéo thả nhiều file / nhiều ảnh (.pdf, .docx, .jpg, .png...)',
  subNoteText = 'Hỗ trợ chọn nhiều lần để cộng dồn tệp; giữ nguyên hình gốc cho PDF/ảnh in và vẽ lại chuẩn SGK cho hình vẽ tay.',
  itemTypeImageLabel = 'Ảnh trang tài liệu',
  onFilesMutated,
}: ExamUploadDropzoneProps) {
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handlePatchFile = (fileId: string, patch: Partial<QueuedExamFile>) => {
    onChangeFiles((prev) =>
      prev.map((f) => (f.id === fileId ? { ...f, ...patch } : f))
    );
  };

  const handleAddFiles = (filesInput: FileList | File[]) => {
    const list = Array.from(filesInput || []);
    if (list.length === 0) return;
    const mapped = list.map(classifyExamUploadFile);
    onChangeFiles((prev) => [...prev, ...mapped]);
    inspectQueuedPdfFilesMetadata(mapped, handlePatchFile);
    onFilesMutated?.();
  };

  const handleMoveFile = (index: number, delta: -1 | 1) => {
    onChangeFiles((prev) => {
      const target = index + delta;
      if (index < 0 || index >= prev.length || target < 0 || target >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    onFilesMutated?.();
  };

  const handleRemoveFile = (id: string) => {
    onChangeFiles((prev) => {
      const removed = prev.find((f) => f.id === id);
      if (removed?.previewUrl) {
        URL.revokeObjectURL(removed.previewUrl);
      }
      return prev.filter((f) => f.id !== id);
    });
    onFilesMutated?.();
  };

  const handleClearAll = () => {
    onChangeFiles((prev) => {
      prev.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      return [];
    });
    onFilesMutated?.();
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (disabled) return;
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      handleAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="space-y-3">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!disabled) setDragActive(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragActive(false);
        }}
        onDrop={handleDrop}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
          disabled
            ? 'border-slate-200 bg-slate-50 cursor-not-allowed opacity-70'
            : dragActive
            ? 'border-blue-500 bg-blue-50/70'
            : 'border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/40'
        }`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
          <FileUp className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-slate-800">{headlineText}</p>
          <p className="text-xs text-slate-500 max-w-2xl mx-auto leading-relaxed">
            {subNoteText}
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          disabled={disabled}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              handleAddFiles(e.target.files);
              e.target.value = '';
            }
          }}
          className="hidden"
        />
      </label>

      {files.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-700">
              Danh sách tệp đã chọn ({files.length} tệp — theo đúng thứ tự xử lý)
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
                className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
              >
                + Thêm tệp/ảnh
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={handleClearAll}
                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
              >
                Xóa tất cả
              </button>
            </div>
          </div>

          <ul className="space-y-2 max-h-[32rem] overflow-y-auto pr-1">
            {files.map((item, idx) => (
              <li
                key={item.id}
                className={`rounded-xl border bg-white px-3 py-2.5 shadow-xs space-y-2 ${
                  item.error ? 'border-red-200 bg-red-50/40' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-700">
                      {idx + 1}
                    </span>

                    {item.previewUrl ? (
                      <img
                        src={item.previewUrl}
                        alt={item.name}
                        className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-cover bg-white"
                      />
                    ) : (
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border text-[11px] font-bold uppercase ${
                          item.error
                            ? 'border-red-200 bg-red-100 text-red-700'
                            : item.kind === 'pdf'
                            ? 'border-rose-200 bg-rose-50 text-rose-700'
                            : item.kind === 'docx'
                            ? 'border-blue-200 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.error ? (
                          <AlertCircle className="h-5 w-5" />
                        ) : item.kind === 'image' ? (
                          <ImageIcon className="h-5 w-5" />
                        ) : item.kind === 'pdf' ? (
                          'PDF'
                        ) : item.kind === 'docx' ? (
                          'DOCX'
                        ) : (
                          <FileText className="h-5 w-5" />
                        )}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs sm:text-sm font-semibold text-slate-800">
                        {item.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                        <span>{formatUploadFileSize(item.size)}</span>
                        <span>·</span>
                        <span>
                          {item.kind === 'image'
                            ? itemTypeImageLabel
                            : item.kind === 'pdf'
                            ? item.pdfTotalPages
                              ? `Tài liệu PDF (${item.pdfTotalPages} trang)`
                              : 'Tài liệu PDF'
                            : item.kind === 'docx'
                            ? 'Word (.docx XML)'
                            : 'Không hợp lệ'}
                        </span>
                      </div>
                      {item.error && (
                        <p className="text-[11px] font-semibold text-red-700 mt-0.5">
                          {item.error}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={disabled || idx === 0}
                      onClick={() => handleMoveFile(idx, -1)}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                      title="Di chuyển lên"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={disabled || idx === files.length - 1}
                      onClick={() => handleMoveFile(idx, 1)}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                      title="Di chuyển xuống"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleRemoveFile(item.id)}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-rose-600 hover:bg-rose-50 hover:border-rose-200 disabled:opacity-35"
                      title="Xóa tệp này"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {item.kind === 'pdf' && !item.error && (
                  <PdfPageRangeControl
                    totalPages={item.pdfTotalPages}
                    inspecting={item.pdfInspecting}
                    inspectError={item.pdfInspectError}
                    value={item.pdfPageRangeInput ?? ''}
                    disabled={disabled}
                    onChange={(nextRange) => {
                      handlePatchFile(item.id, { pdfPageRangeInput: nextRange });
                      onFilesMutated?.();
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
