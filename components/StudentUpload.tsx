'use client';

import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ClipboardPaste,
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  KeyRound,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';

interface ParsedStudentRow {
  order_index: number;
  full_name: string;
  student_code: string;
  access_code: string;
}

interface StudentUploadProps {
  classId: string;
  classNameLabel: string;
  onImported: () => void;
}

function generateRandomCode(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function isHeaderRow(cells: string[]): boolean {
  const joined = cells.join(' ').toLowerCase();
  return (
    joined.includes('họ và tên') ||
    joined.includes('họ tên') ||
    joined.includes('số báo danh') ||
    joined.includes('mã học sinh') ||
    joined.includes('stt') ||
    joined.includes('full_name')
  );
}

export function StudentUpload({ classId, classNameLabel, onImported }: StudentUploadProps) {
  const { supabase } = useSupabase();
  const [mode, setMode] = useState<'paste' | 'file'>('paste');
  const [pastedText, setPastedText] = useState('');
  const [autoGenerateAccessCode, setAutoGenerateAccessCode] = useState(true);
  const [previewRows, setPreviewRows] = useState<ParsedStudentRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const parseRawText = (raw: string) => {
    const lines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const parsed: ParsedStudentRow[] = [];

    lines.forEach((line, idx) => {
      let cols: string[] = [];
      if (line.includes('\t')) {
        cols = line.split('\t').map((c) => c.trim());
      } else if (line.includes(';')) {
        cols = line.split(';').map((c) => c.trim());
      } else if (line.includes(',')) {
        cols = line.split(',').map((c) => c.trim());
      } else {
        // Tách theo khoảng trắng nhiều ký tự hoặc cấu trúc: "1 Nguyễn Văn A 12A10_01"
        const parts = line.split(/\s{2,}/).map((c) => c.trim());
        if (parts.length >= 2) {
          cols = parts;
        } else {
          const tokens = line.split(/\s+/);
          if (tokens.length >= 3 && /^\d+$/.test(tokens[0])) {
            const stt = tokens[0];
            const sbd = tokens[tokens.length - 1];
            const name = tokens.slice(1, -1).join(' ');
            cols = [stt, name, sbd];
          } else if (tokens.length >= 2) {
            const sbd = tokens[tokens.length - 1];
            const name = tokens.slice(0, -1).join(' ');
            cols = [name, sbd];
          }
        }
      }

      if (cols.length === 0 || isHeaderRow(cols)) {
        return;
      }

      let orderIndex = parsed.length + 1;
      let fullName = '';
      let studentCode = '';
      let accessCode = '';

      if (cols.length >= 3 && /^\d+$/.test(cols[0])) {
        orderIndex = parseInt(cols[0], 10);
        fullName = cols[1] || '';
        studentCode = cols[2] || '';
        accessCode = cols[3] || '';
      } else if (cols.length >= 2) {
        fullName = cols[0] || '';
        studentCode = cols[1] || '';
        accessCode = cols[2] || '';
      }

      if (fullName && studentCode) {
        parsed.push({
          order_index: orderIndex,
          full_name: fullName,
          student_code: studentCode.toUpperCase(),
          access_code: accessCode || (autoGenerateAccessCode ? generateRandomCode() : ''),
        });
      } else if (fullName && idx >= 0) {
        // Nếu người dùng chỉ dán danh sách tên không có SBD, tự sinh SBD theo lớp + STT
        parsed.push({
          order_index: orderIndex,
          full_name: fullName,
          student_code: `${classNameLabel.replace(/\s+/g, '').toUpperCase()}_${String(orderIndex).padStart(2, '0')}`,
          access_code: autoGenerateAccessCode ? generateRandomCode() : '',
        });
      }
    });

    setPreviewRows(parsed);
    setMessage(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        throw new Error('File Excel/CSV không có dữ liệu sheet.');
      }
      const sheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: '',
      });

      const parsed: ParsedStudentRow[] = [];

      rows.forEach((row, index) => {
        const keys = Object.keys(row);
        const findVal = (patterns: string[]): string => {
          const matchedKey = keys.find((k) =>
            patterns.some((p) => k.toLowerCase().includes(p))
          );
          return matchedKey ? String(row[matchedKey] ?? '').trim() : '';
        };

        let sttRaw = findVal(['stt', 'thứ tự', 'no']);
        let fullName = findVal(['họ và tên', 'họ tên', 'tên', 'name', 'học sinh']);
        let studentCode = findVal(['số báo danh', 'sbd', 'mã học sinh', 'mã hs', 'code', 'id']);
        const accessCodeRaw = findVal(['mã truy cập', 'access', 'pin', 'mật khẩu']);

        if (!fullName && !studentCode) {
          const values = Object.values(row).map((v) => String(v ?? '').trim());
          if (values.length >= 3 && /^\d+$/.test(values[0])) {
            sttRaw = values[0];
            fullName = values[1];
            studentCode = values[2];
          } else if (values.length >= 2) {
            fullName = values[0];
            studentCode = values[1];
          }
        }

        if (!fullName) return;

        const orderIndex = /^\d+$/.test(sttRaw) ? parseInt(sttRaw, 10) : index + 1;
        const finalCode =
          studentCode ||
          `${classNameLabel.replace(/\s+/g, '').toUpperCase()}_${String(orderIndex).padStart(2, '0')}`;

        parsed.push({
          order_index: orderIndex,
          full_name: fullName,
          student_code: finalCode.toUpperCase(),
          access_code: accessCodeRaw || (autoGenerateAccessCode ? generateRandomCode() : ''),
        });
      });

      setPreviewRows(parsed);
      setMessage(
        parsed.length > 0
          ? { type: 'success', text: `Đã đọc thành công ${parsed.length} học sinh từ file.` }
          : { type: 'error', text: 'Không tìm thấy cột Họ tên / Số báo danh hợp lệ trong file.' }
      );
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi đọc file Excel/CSV.',
      });
    }
  };

  const handleSaveToSupabase = async () => {
    if (!supabase) {
      setMessage({ type: 'error', text: 'Chưa cấu hình kết nối Supabase.' });
      return;
    }
    if (previewRows.length === 0) {
      setMessage({ type: 'error', text: 'Chưa có dữ liệu học sinh để lưu.' });
      return;
    }

    setSaving(true);
    setMessage(null);

    try {
      const payload = previewRows.map((row) => ({
        class_id: classId,
        order_index: row.order_index,
        full_name: row.full_name,
        student_code: row.student_code,
        access_code: row.access_code || null,
      }));

      const { error } = await supabase
        .from('students')
        .upsert(payload, { onConflict: 'class_id,student_code' });

      if (error) {
        throw new Error(error.message);
      }

      setMessage({
        type: 'success',
        text: `Đã lưu ${payload.length} học sinh vào lớp ${classNameLabel}.`,
      });
      setPreviewRows([]);
      setPastedText('');
      onImported();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi khi lưu danh sách học sinh.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateCodes = () => {
    setPreviewRows((prev) =>
      prev.map((row) => ({
        ...row,
        access_code: generateRandomCode(),
      }))
    );
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Nhập nhanh học sinh cho lớp {classNameLabel}
          </h3>
          <p className="text-xs text-slate-500">
            Cột chuẩn: STT, Họ và tên, Số báo danh / Mã học sinh (hỗ trợ dán từ Excel/Word hoặc tải .xlsx/.csv)
          </p>
        </div>

        <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode('paste')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'paste'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            <span>Dán từ Excel/Word</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('file')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'file'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Tải file .xlsx / .csv</span>
          </button>
        </div>
      </div>

      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          checked={autoGenerateAccessCode}
          onChange={(e) => setAutoGenerateAccessCode(e.target.checked)}
          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
        />
        <span>Tự động tạo mã truy cập nhanh (6 ký tự) cho học sinh chưa có mã</span>
      </label>

      {mode === 'paste' ? (
        <div className="space-y-2.5">
          <textarea
            rows={5}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder={`Dán bảng từ Excel hoặc Word vào đây. Ví dụ:\n1\tNguyễn Văn An\t12A10_01\n2\tTrần Thị Bình\t12A10_02\n3\tLê Minh Cường\t12A10_03`}
            className="w-full rounded-lg border border-slate-300 p-3 text-sm font-mono text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          <button
            type="button"
            onClick={() => parseRawText(pastedText)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-900 transition-colors"
          >
            <span>Phân tích dữ liệu dán</span>
          </button>
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50/40 transition-colors">
          <Upload className="h-8 w-8 text-blue-600 mb-2" />
          <span className="text-sm font-medium text-slate-700">
            Chọn file Excel (.xlsx, .xls) hoặc CSV (.csv)
          </span>
          <span className="text-xs text-slate-500 mt-1">
            Hệ thống tự nhận diện cột STT, Họ và tên, Số báo danh
          </span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>
      )}

      {message && (
        <div
          className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-sm ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {previewRows.length > 0 && (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">
              Xem trước ({previewRows.length} học sinh)
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRegenerateCodes}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Tạo lại mã truy cập</span>
              </button>
              <button
                type="button"
                onClick={handleSaveToSupabase}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Lưu danh sách vào lớp</span>
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">STT</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">
                    Họ và tên
                  </th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">
                    Số báo danh / Mã HS
                  </th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">
                    Mã truy cập
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {previewRows.map((row, idx) => (
                  <tr key={`${row.student_code}-${idx}`}>
                    <td className="px-3 py-2 text-slate-600">{row.order_index}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">{row.full_name}</td>
                    <td className="px-3 py-2 font-mono text-xs text-blue-700">
                      {row.student_code}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-600">
                      {row.access_code || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
