import React, { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Snackbar from "@mui/material/Snackbar";
import { ADVICE_EVENT, forgetAdvice, keptAdvice } from "../../../../utils/answerAdvice";

// The advice on the last saved answer, beside whatever the screen says about the save itself. It stays until it is
// closed or the task is saved again: it is read at leisure, on the page that loaded after the save.
const AnswerAdvice = () => {
  const [advice, setAdvice] = useState(keptAdvice);

  useEffect(() => {
    const read = () => setAdvice(keptAdvice());
    window.addEventListener(ADVICE_EVENT, read);
    return () => window.removeEventListener(ADVICE_EVENT, read);
  }, []);

  if (!advice) return null;
  const close = () => {
    forgetAdvice();
    setAdvice(null);
  };

  return (
    <Snackbar open anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
      <Alert severity="warning" onClose={close} elevation={3}>
        <AlertTitle>Task {advice.task} is saved. Please check:</AlertTitle>
        {advice.messages.map((message, index) => (
          <div key={index}>{message}</div>
        ))}
      </Alert>
    </Snackbar>
  );
};

export default AnswerAdvice;
