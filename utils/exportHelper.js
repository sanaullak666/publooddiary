/**
 * Escapes CSV fields and neutralizes spreadsheet formula injection (=, +, -, @, tab, CR).
 */
function escapeCsvField(val) {
  if (val === null || val === undefined) return '""';
  let str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  str = str.replace(/"/g, '""');
  return `"${str}"`;
}

function generateCSV(donors) {
  const headers = [
    'ID',
    'Name',
    'Date of Birth',
    'Gender',
    'Blood Group',
    'Weight (kg)',
    'Register Number',
    'Department',
    'Contact Number',
    'Alt Contact Number',
    'Email',
    'Address',
    'City',
    'District',
    'State/UT',
    'PIN Code',
    'Languages',
    'Last Donated Date',
    'Eligibility',
    'Approval Status',
    'Active Status',
    'Has Health Problem',
    'Health Problem Details',
    'Has Regular Medicine',
    'Medicine Details',
    'Consumes Alcohol/Substance',
    'Registered Date'
  ];

  const rows = donors.map(d => [
    d.id,
    d.name,
    d.date_of_birth || 'N/A',
    d.gender || 'N/A',
    d.blood_group,
    d.weight_kg || 'N/A',
    d.register_number,
    d.department,
    d.contact_number,
    d.alt_contact_number || 'N/A',
    d.email,
    d.address || 'N/A',
    d.city || 'N/A',
    d.district || 'N/A',
    d.state_ut,
    d.pin_code || 'N/A',
    Array.isArray(d.languages) ? d.languages.join('; ') : d.languages,
    d.last_donated_date || 'Never',
    d.eligibility ? d.eligibility.text : 'Unknown',
    d.approval_status || 'approved',
    Number(d.is_active) === 0 ? 'Inactive' : 'Active',
    d.has_health_problem ? 'Yes' : 'No',
    d.health_problem_details || 'N/A',
    d.has_regular_medicine ? 'Yes' : 'No',
    d.medicine_details || 'N/A',
    d.consumes_alcohol_substance ? 'Yes' : 'No',
    d.created_at
  ]);

  const csvLines = [
    headers.map(escapeCsvField).join(','),
    ...rows.map(row => row.map(escapeCsvField).join(','))
  ];

  return '\uFEFF' + csvLines.join('\n');
}

module.exports = {
  generateCSV,
  escapeCsvField
};
