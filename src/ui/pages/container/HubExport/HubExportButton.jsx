import React, { Suspense, useState } from "react";
import PropTypes from "prop-types";
import { useSelector } from "react-redux";
import userRole from "../../../../utils/UserMappedByRole/Roles";
import CustomButton from "../../component/common/Button";

// its own chunk: it is read only by the few who export
const HubExportDialog = React.lazy(() => import("./HubExportDialog"));

/**
 * The way to the Hugging Face export from the settings of a project with custom questions. The server lets the
 * organisation's owner and admins see exports and the exclusion list and send a built one to a private repository;
 * only the owner builds and publishes one.
 */
const HubExportButton = ({ projectId, projectTitle, organizationId }) => {
  const role = useSelector((state) => state?.fetchLoggedInUserData?.data?.role);
  const [open, setOpen] = useState(false);
  if (role !== userRole.OrganizationOwner && role !== userRole.Admin) return null;
  return (
    <>
      <CustomButton
        sx={{ borderRadius: 3, width: "100%" }}
        onClick={() => setOpen(true)}
        label="Export to Hugging Face"
      />
      {open && (
        <Suspense fallback={null}>
          <HubExportDialog
            key={projectId}
            projectId={projectId}
            projectTitle={projectTitle}
            organizationId={organizationId}
            owner={role === userRole.OrganizationOwner}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
};

HubExportButton.propTypes = {
  projectId: PropTypes.string.isRequired,
  projectTitle: PropTypes.string,
  organizationId: PropTypes.number,
};

export default HubExportButton;
