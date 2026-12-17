import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';

export default function AttendanceReportExport({ apiUrl, token }) {
  const [subjects, setSubjects] = useState([]);
  const [report, setReport] = useState([]);
  const [filterType, setFilterType] = useState('ALL'); // ALL | NCDC | NORMAL
  const [loading, setLoading] = useState(false);

  const fetchReport = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiUrl}/api/teacher/attendance-report`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setSubjects(data.subjects || []);
        setReport(data.report || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, []);

  const filteredData = report.filter((student) => {
    if (filterType === 'NCDC') return student.status === 'NC' || student.status === 'DC';
    if (filterType === 'NORMAL') return student.status === 'Normal';
    return true;
  });

  const buildRows = () =>
    filteredData.map((s) => {
      const row = {
        'Roll Number': s.roll_number,
        'Student Name': s.full_name,
        Email: s.email,
      };
      subjects.forEach((sub) => {
        const subData = s.subjects[sub] || { attended: 0, total: 0, percentage: 0 };
        row[`${sub} (%)`] = `${subData.attended}/${subData.total} (${subData.percentage}%)`;
      });
      row['Total Attended'] = `${s.total_attended}/${s.total_classes}`;
      row['Overall %'] = `${s.overall_percentage}%`;
      row['Status (Normal/NC/DC)'] = s.status;
      return row;
    });

  const downloadExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(buildRows());
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Attendance Report');
    XLSX.writeFile(workbook, `Attendance_${filterType}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const downloadCSV = () => {
    const worksheet = XLSX.utils.json_to_sheet(buildRows());
    const csv = XLSX.utils.sheet_to_csv(worksheet);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Attendance_${filterType}_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  return (
    <div style={{ padding: '20px', background: '#fff', borderRadius: '12px', marginTop: '20px' }}>
      <h3>Student Performance & NC/DC List</h3>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <button onClick={() => setFilterType('ALL')}>All Students ({report.length})</button>
        <button onClick={() => setFilterType('NCDC')}>
          NC / DC List ({report.filter((s) => s.status !== 'Normal').length})
        </button>
        <button onClick={() => setFilterType('NORMAL')}>
          Normal / Eligible ({report.filter((s) => s.status === 'Normal').length})
        </button>
        <button onClick={downloadExcel} style={{ background: '#16a34a', color: '#fff' }}>
          Download Excel (.xlsx)
        </button>
        <button onClick={downloadCSV} style={{ background: '#2563eb', color: '#fff' }}>
          Download CSV
        </button>
      </div>

      {loading ? (
        <p>Loading report...</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table border="1" cellPadding="8" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th>Roll No</th>
                <th>Name</th>
                {subjects.map((sub) => (
                  <th key={sub}>{sub}</th>
                ))}
                <th>Overall %</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredData.map((s) => (
                <tr key={s.user_id}>
                  <td>{s.roll_number}</td>
                  <td>{s.full_name}</td>
                  {subjects.map((sub) => (
                    <td key={sub}>{s.subjects[sub]?.percentage ?? 0}%</td>
                  ))}
                  <td><strong>{s.overall_percentage}%</strong></td>
                  <td style={{ color: s.status === 'Normal' ? 'green' : 'red', fontWeight: 'bold' }}>
                    {s.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}