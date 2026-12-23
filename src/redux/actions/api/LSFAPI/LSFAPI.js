import axiosInstance from "../../../../utils/API_Instance/API_Instance";
import { keepAdvice } from "../../../../utils/answerAdvice";

const stripBidiIsolates = (value) => {
  if (typeof value === "string") {
    return value.replace(/[\u2066\u2067\u2068\u2069]/g, "");
  }
  if (Array.isArray(value)) return value.map(stripBidiIsolates);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        stripBidiIsolates(entry),
      ]),
    );
  }
  return value;
};

const cleanOcrBidiIsolates = (value) => {
  const isOcrBidiEditor =
    typeof document !== "undefined" &&
    document.documentElement.dataset.ocrBidiActive === "true";

  return isOcrBidiEditor ? stripBidiIsolates(value) : value;
};

// A number box holding text that is no number ("1947-", "e") reports no value, so what would be sent is not what is on
// screen. Such a save is not sent: it is refused in the shape of the server's refusal, so each screen keeps the form and
// says why. A box of a hidden question is left alone: nothing of it is stored.
const unreadNumber = () => {
  const box = Array.from(document.querySelectorAll('.label-studio-root input[type="number"]')).find(
    (input) => input.validity.badInput && input.offsetParent !== null,
  );
  return (
    box && {
      status: 400,
      data: { message: `${box.getAttribute("aria-label")}: this is not a number. Correct it or empty the box.` },
    }
  );
};

const fetchProject = async (projectID) => {
  try {
    let response = await axiosInstance.get(`/projects/${projectID}`);
    return response.data;
  } catch (err) {
    return err;
  }
};

const fetchTask = async (taskID) => {
  try {
    let response = await axiosInstance.get(`/task/${taskID}`);
    return response.data;
  } catch (err) {
    return err;
  }
};

const fetchPrediction = async (taskID) => {
  try {
    let response = await axiosInstance.get(`/task/${taskID}/predictions/`);
    return response.data;
  } catch (err) {
    return err;
  }
};

const fetchAnnotation = async (taskID) => {
  try {
    let response = await axiosInstance.get(`/task/${taskID}/annotations/`);
    return response.data;
  } catch (err) {
    return err;
  }
};

const postAnnotation = async (
  result,
  task,
  completed_by,
  load_time,
  lead_time,
  annotation_status,
  notes
) => {
  const refused = unreadNumber();
  if (refused) return refused;
  try {
    const res = await axiosInstance.post(`/annotation/`, {
      result: cleanOcrBidiIsolates(result),
      task: task,
      completed_by: completed_by,
      lead_time: (new Date() - load_time) / 1000 + Number(lead_time ?? 0),
      annotation_status: annotation_status,
      annotation_notes: notes,
    });
    keepAdvice(task, res);
    return res;
  } catch (err) {
    return err;
  }
};

const postReview = async (
  result,
  task,
  completed_by,
  parentAnnotation,
  load_time,
  lead_time,
  review_status,
  annotation_notes,
  review_notes
) => {
  const refused = unreadNumber();
  if (refused) return refused;
  try {
    const res = await axiosInstance.post(`/annotation/`, {
      result: cleanOcrBidiIsolates(result),
      task: task,
      completed_by: completed_by,
      parent_annotation: parentAnnotation,
      lead_time: (new Date() - load_time) / 1000 + Number(lead_time ?? 0),
      annotation_status: review_status,
      annotation_notes: annotation_notes,
      review_notes:review_notes,
      mode: "review",
    });
    keepAdvice(task, res);
  } catch (err) {
    return err;
  }
};




const patchAnnotation = async (
  taskId,
  result,
  annotationID,
  load_time,
  lead_time,
  annotation_status,
  notes,
  autoSave=false,
  languages,
  ocr_domain
) => {
  // Skip sends no answers, so it is not held back
  const refused = (annotation_status !== "skipped" || autoSave) && unreadNumber();
  if (refused) return refused;
  try {
    const res = await axiosInstance.patch(`/annotation/${annotationID}/`, {
      // Skip sends no answers; auto-save of a skipped row does (the backend reads them on every auto-save)
      ...((annotation_status !== "skipped" || autoSave) && {
        result: cleanOcrBidiIsolates(result),
      }),
      ...(annotation_status && {
        lead_time: (new Date() - load_time) / 1000 + Number(lead_time ?? 0),
        annotation_status: annotation_status,
      }),
      task_id: taskId,
      annotation_notes: notes,
      ...(languages && {languages: languages.current}),
      ...(ocr_domain && {ocr_domain: ocr_domain.current}),
      ...(autoSave && { auto_save: true }),
    });
    if (!autoSave) keepAdvice(taskId, res);
    return res;
  } catch (err) {
    return err;
  }
};

const patchReview = async (
  taskId,
  annotationID,
  load_time,
  lead_time,
  review_status,
  result,
  parentAnnotation,
  reviewnotes,
  autoSave=false,
  languages,
  ocr_domain
) => {
  // Skip sends no answers, so it is not held back
  const refused = (review_status !== "skipped" || autoSave) && unreadNumber();
  if (refused) return refused;
  // Skip sends no answers; auto-save of a skipped row does (the backend reads them on every auto-save)
  const answers = (review_status !== "skipped" || autoSave) && {
    result: cleanOcrBidiIsolates(result),
  };
  try {
    const res = await axiosInstance.patch(`/annotation/${annotationID}/`, {
      lead_time: (new Date() - load_time) / 1000 + Number(lead_time ?? 0),
      annotation_status: review_status,
      ...answers,
      task_id: taskId,
      review_notes: reviewnotes,
      ...((review_status === "to_be_revised" ||
        review_status === "accepted" ||
        review_status === "accepted_with_minor_changes" ||
        review_status === "accepted_with_major_changes") && {
        lead_time: (new Date() - load_time) / 1000 + Number(lead_time ?? 0),
        annotation_status: review_status,
        result: cleanOcrBidiIsolates(result),
        parent_annotation: parentAnnotation,
        review_notes: reviewnotes,
      }),
      ...(languages && {languages: languages.current}),
      ...(ocr_domain && {ocr_domain: ocr_domain.current}),
      ...(autoSave && { auto_save: true }),
    });
    if (!autoSave) keepAdvice(taskId, res);
    return res;
    // if (review_status === "to_be_revised") {
    //   await axiosInstance.patch(`/annotation/${parentAnnotation}/`, {
    //     annotation_status: review_status,
    //   });
    // }
  } catch (err) {
    return err;
  }
};


const patchSuperChecker = async (
  taskId,
  annotationID,
  load_time,
  lead_time,
  review_status,
  result,
  parentAnnotation,
  superchecknotes,
  autoSave=false,
  languages,
  ocr_domain
) => {
  // Skip sends no answers, so it is not held back
  const refused = (review_status !== "skipped" || autoSave) && unreadNumber();
  if (refused) return refused;
  console.log(superchecknotes,"superchecknotes")
  // as in patchReview: Skip sends no answers, auto-save of a skipped row does
  const answers = (review_status !== "skipped" || autoSave) && {
    result: cleanOcrBidiIsolates(result),
  };
  try {
    const res = await axiosInstance.patch(`/annotation/${annotationID}/`, {
      lead_time: (new Date() - load_time) / 1000 + Number(lead_time ?? 0),
      annotation_status: review_status,
      task_id: taskId,
      ...answers,
      parent_annotation: parentAnnotation,
      supercheck_notes: superchecknotes,
      ...(languages && {languages: languages.current}),
      ...(ocr_domain && {ocr_domain: ocr_domain.current}),
      ...(autoSave && { auto_save: true }),
    });
    if (!autoSave) keepAdvice(taskId, res);
    return res;
   
  } catch (err) {
    return err;
  }
};




const deleteAnnotation = async (annotationID) => {
  try {
    await axiosInstance.delete(`/annotation/${annotationID}/`);
  } catch (err) {
    return err;
  }
};

const getNextProject = async (projectID, taskID, mode = "annotation") => {
  try {
    let labellingMode = localStorage.getItem("labellingMode");
    let searchFilters = JSON.parse(localStorage.getItem("searchFilters"));
    let requestUrl = `/projects/${projectID}/next/`;
    //  if (localStorage.getItem("labelAll")) {
    //   //requestUrl += labellingMode ? `?task_status=${labellingMode}` : ""
    //   Object?.keys(searchFilters)?.forEach(key => {
    //     requestUrl += `&${key}=${this.searchFilters[key]}`;
    //   });
    // }
    for (let key in searchFilters) {
      if (searchFilters[key] && localStorage.getItem("labelAll")) {
        requestUrl += `?${key}=${searchFilters[key]}`;
      }
    }
    let response = await axiosInstance.post(requestUrl, {
      id: projectID,
      current_task_id: taskID,
      ...(mode === "annotation" && {
        mode: "annotation",
        annotation_status: labellingMode,
      }),
      ...(mode === "review" && {
        mode: "review",
        annotation_status: labellingMode,
      }),
      ...(mode === "supercheck" && {
        mode: "supercheck",
        annotation_status: labellingMode,
      }),
    });
    if (response.status === 204) {
      // message.error("Error getting next task.");
    } else {
      return response.data;
    }
  } catch (err) {
    return err;
  }
};

const getProjectsandTasks = async (projectID, taskID) => {
  return Promise.all([
    fetchProject(projectID),
    fetchTask(taskID),
    fetchAnnotation(taskID),
    fetchPrediction(taskID),
  ]);
};
export {
  getProjectsandTasks,
  postAnnotation,
  getNextProject,
  patchAnnotation,
  deleteAnnotation,
  fetchAnnotation,
  postReview,
  patchReview,
  patchSuperChecker,
};
