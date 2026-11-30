import React from "react";
import { useTranslation } from "react-i18next";

export default function PageLoader() {
  const { t } = useTranslation();
  return (
    <div className="page-loader" role="status" aria-live="polite" aria-label={t("content.loading")}>
      <span className="page-loader-seal" aria-hidden="true">心</span>
    </div>
  );
}
