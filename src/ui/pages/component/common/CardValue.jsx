// The value on a detail card (project, dataset). A long one, such as a description, scrolls inside the card by wheel
// and touch, and while it has more than it shows also by keyboard: the box takes focus, named by the card's title.
import { Typography } from "@mui/material";
import PropTypes from "prop-types";
import React, { useEffect, useRef, useState } from "react";
import DatasetStyle from "../../../styles/Dataset";

const CardValue = ({ children, labelledBy }) => {
  const classes = DatasetStyle();
  const box = useRef(null);
  const [scrolls, setScrolls] = useState(false);

  useEffect(() => {
    const measure = () => setScrolls(box.current.scrollHeight > box.current.clientHeight);
    measure();
    if (!window.ResizeObserver) return undefined;
    // a narrower card or a late font wraps the text anew
    const observer = new ResizeObserver(measure);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [children]);

  return (
    <Typography
      ref={box}
      component="div"
      variant="body2"
      color="black"
      className={classes.modelValue}
      {...(scrolls && { tabIndex: 0, role: "group", "aria-labelledby": labelledBy })}
    >
      {children}
    </Typography>
  );
};

CardValue.propTypes = {
  children: PropTypes.node,
  labelledBy: PropTypes.string.isRequired,
};

export default CardValue;
