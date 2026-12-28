const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.logout': 'Signed out',
  'auth.password_reset': 'Reset password',
  'auth.password_reset_requested': 'Requested password reset',
  'profile.updated': 'Updated profile',
  'profile.password_changed': 'Changed password',
  'profile.avatar_updated': 'Updated profile picture',
  'profile.avatar_removed': 'Removed profile picture',
  'session.revoked': 'Revoked a session',
  'session.revoked_others': 'Signed out other sessions',
  'user.created': 'Created a user',
  'user.updated': 'Updated a user',
  'user.deleted': 'Deleted a user',
  'role.created': 'Created a role',
  'role.updated': 'Updated a role',
  'role.deleted': 'Deleted a role',
  'role.permissions_updated': 'Changed role permissions',
  'admin.super_admin_bootstrapped': 'Super Admin bootstrapped',
  'order.created': 'Added buyer order',
  'order.updated': 'Edited buyer order',
  'job.created': 'Raised job card',
  'job.updated': 'Edited job card',
  'inspection.created': 'Recorded inspection report',
  'inspection.updated': 'Corrected inspection report',
  'jobwork.created': 'Added jobwork challan',
  'jobwork.updated': 'Edited jobwork challan',
  'part.created': 'Added part',
  'part.updated': 'Edited part',
  'party.created': 'Added party',
  'party.updated': 'Edited party',
  'machine.created': 'Added machine',
  'machine.updated': 'Edited machine',
  'process.created': 'Added process',
  'process.updated': 'Edited process',
  'instrument.created': 'Added instrument',
  'instrument.updated': 'Edited instrument',
  'employee.created': 'Added employee',
  'employee.updated': 'Edited employee',
  'order.cancelled': 'Cancelled buyer order',
  'order.reopened': 'Reopened buyer order',
  'job.cancelled': 'Cancelled job card',
  'job.closed': 'Closed job card',
  'job.reopened': 'Reopened job card',
  'inspection.deleted': 'Deleted inspection report',
  'jobwork.received': 'Received jobwork on challan',
  'jobwork.invoiced': 'Set invoice number on challan',
  'jobwork.receipt_deleted': 'Removed inward entry from challan',
  'jobwork.deleted': 'Deleted jobwork challan',
  'dispatch.created': 'Dispatched',
  'dispatch.updated': 'Corrected dispatch',
  'backup.created': 'Made a backup',
  'dispatch.deleted': 'Removed dispatch',
  'instrument.calibrated': 'Recorded calibration of',
  'attendance.saved': 'Saved attendance',
  'production.created': 'Added production report',
  'production.updated': 'Edited production report',
  'production.deleted': 'Deleted production report',
  'master.deleted': 'Deleted master record',
};

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action.replace(/[._]/g, ' ');
}

/** Adds the record an entry refers to, e.g. "Raised job card · JC/26-27/12". */
export function activitySummary(action: string, metadata: Record<string, unknown> | null, withRecord = true): string {
  const part = (key: string) => (typeof metadata?.[key] === 'string' ? (metadata[key] as string) : '');
  const label = actionLabel(action);
  const record = part('ref');
  return withRecord && record ? `${label} · ${record}` : label;
}
