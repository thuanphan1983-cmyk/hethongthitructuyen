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
import { upsertStudents } from '@/lib/db';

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

function looksLikeStudentCode(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) return false;
  // Chỉ coi là mã HS/SBD khi có chữ số hoặc dấu gạch nối/gạch dưới (tránh cắt nhầm tên riêng như "Anh", "Bảo")
  return /[\d_-]/.test(trimmed);
}

function allocateUniqueStudentCode(
  rawCode: string,
  preferredOrder: number,
  usedCodes: Set<string>
): string {
  const trimmed = rawCode.trim().toUpperCase();
  if (trimmed) {
    if (!usedCodes.has(trimmed)) {
      usedCodes.add(trimmed);
      return trimmed;
    }
    let suffix = 2;
    while (usedCodes.has(`${trimmed}_${suffix}`)) {
      suffix += 1;
    }
    const disambiguated = `${trimmed}_${suffix}`;
    usedCodes.add(disambiguated);
    return disambiguated;
  }

  let seq = Math.max(1, preferredOrder);
  let candidate = `HS${String(seq).padStart(2, '0')}`;
  while (usedCodes.has(candidate)) {
    seq += 1;
    candidate = `HS${String(seq).padStart(2, '0')}`;
  }
  usedCodes.add(candidate);
  return candidate;
}

export function StudentUpload({ classId, classNameLabel, onImported }: StudentUploadProps) {
  const { db } = useSupabase();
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
    const usedCodes = new Set<string>();

    lines.forEach((line) => {
      let orderIndex = parsed.length + 1;
      let fullName = '';
      let rawStudentCode = '';
      let accessCode = '';

      const hasExplicitDelimiter =
        line.includes('\t') ||
        line.includes(';') ||
        line.includes(',') ||
        /\s{2,}/.test(line);

      if (hasExplicitDelimiter) {
        let cols: string[] = [];
        if (line.includes('\t')) {
          cols = line.split('\t').map((c) => c.trim());
        } else if (line.includes(';')) {
          cols = line.split(';').map((c) => c.trim());
        } else if (line.includes(',')) {
          cols = line.split(',').map((c) => c.trim());
        } else {
          cols = line.split(/\s{2,}/).map((c) => c.trim());
        }

        while (cols.length > 0 && !cols[cols.length - 1]) {
          cols.pop();
        }
        if (cols.length === 0 || isHeaderRow(cols)) {
          return;
        }

        if (cols.length === 1) {
          fullName = cols[0];
        } else if (cols.length === 2) {
          if (/^\d+[.)]?$/.test(cols[0])) {
            orderIndex = parseInt(cols[0], 10);
            fullName = cols[1] || '';
          } else {
            fullName = cols[0] || '';
            rawStudentCode = cols[1] || '';
          }
        } else if (/^\d+[.)]?$/.test(cols[0])) {
          orderIndex = parseInt(cols[0], 10);
          fullName = cols[1] || '';
          rawStudentCode = cols[2] || '';
          accessCode = cols[3] || '';
        } else {
          fullName = cols[0] || '';
          rawStudentCode = cols[1] || '';
          accessCode = cols[2] || '';
        }
      } else {
        const tokens = line.split(/\s+/).filter(Boolean);
        if (tokens.length === 0 || isHeaderRow(tokens)) {
          return;
        }

        let remaining = tokens;
        if (tokens.length >= 2 && /^\d+[.)]?$/.test(tokens[0])) {
          orderIndex = parseInt(tokens[0], 10);
          remaining = tokens.slice(1);
        }

        if (remaining.length >= 2 && looksLikeStudentCode(remaining[remaining.length - 1])) {
          rawStudentCode = remaining[remaining.length - 1];
          fullName = remaining.slice(0, -1).join(' ');
        } else {
          fullName = remaining.join(' ');
        }
      }

      fullName = fullName.trim();
      if (!fullName) return;

      const finalCode = allocateUniqueStudentCode(rawStudentCode, orderIndex, usedCodes);

      parsed.push({
        order_index: orderIndex,
        full_name: fullName,
        student_code: finalCode,
        access_code: accessCode || (autoGenerateAccessCode ? generateRandomCode() : ''),
      });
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
      const usedCodes = new Set<string>();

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
          const values = Object.values(row)
            .map((v) => String(v ?? '').trim())
            .filter(Boolean);
          if (values.length === 1) {
            fullName = values[0];
          } else if (values.length >= 2 && /^\d+$/.test(values[0])) {
            sttRaw = values[0];
            fullName = values[1];
            studentCode = values[2] || '';
          } else if (values.length >= 2) {
            fullName = values[0];
            studentCode = values[1];
          }
        }

        if (!fullName) return;

        const orderIndex = /^\d+$/.test(sttRaw) ? parseInt(sttRaw, 10) : index + 1;
        const finalCode = allocateUniqueStudentCode(studentCode, orderIndex, usedCodes);

        parsed.push({
          order_index: orderIndex,
          full_name: fullName,
          student_code: finalCode,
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
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveToSupabase = async () => {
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

      await upsertStudents(db, payload);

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
            Hỗ trợ dán 1 cột Họ và tên (tự sinh HS01, HS02...), cặp STT + Họ tên, hoặc đủ cột STT, Họ tên, SBD từ Excel/Word / .xlsx / .csv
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
            placeholder={`Dán từ Excel/Word (chỉ cần Họ tên hoặc đủ cột đều được). Ví dụ:\nNguyễn Công Anh\nTrần Đức Anh\nhoặc:\n1\tNguyễn Công Anh\tHS01`}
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
