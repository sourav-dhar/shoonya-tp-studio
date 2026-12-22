// How often the super checker may still reject a task. The limit is the project's and the count the task's: until both
// are known, for the project in the address, nothing is said and Reject is off.
export const revisionLimit = (project, projectId, task) => {
  const limit = String(project?.id) === String(projectId) ? project.revision_loop_count : undefined;
  const used = task?.revision_loop_count?.super_check_count;
  const known = Number.isInteger(limit) && Number.isInteger(used);
  return { known, canReject: known && limit > used, left: known ? limit - used : undefined };
};
