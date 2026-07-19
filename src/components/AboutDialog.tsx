import "./AboutDialog.css";

import { Button, Dialog, type DialogProps } from "@blueprintjs/core";
import type { ReactNode } from "react";

import { langFormat } from "@/lang";

const DialogWithChildren = Dialog as unknown as (
  props: DialogProps & { children?: ReactNode },
) => JSX.Element;

type AboutDialogProps = {
  isOpen: boolean;
  onClose: () => void;
};

const AboutDialog = ({ isOpen, onClose }: AboutDialogProps) => (
  <DialogWithChildren
    className="ibf-about-dialog"
    isOpen={isOpen}
    onClose={onClose}
    title={langFormat("about.title")}
  >
    <div className="bp3-dialog-body ibf-about-dialog__body">
      <p className="ibf-about-dialog__lead">{langFormat("about.lead")}</p>
      <section className="ibf-about-dialog__section">
        <h3>{langFormat("about.editor.title")}</h3>
        <p>{langFormat("about.editor.body")}</p>
        <a
          href="https://github.com/TeselaGen/tg-oss"
          target="_blank"
          rel="noreferrer"
        >
          {langFormat("about.editor.link")}
        </a>
      </section>
      <section className="ibf-about-dialog__section">
        <h3>{langFormat("about.license.title")}</h3>
        <p>{langFormat("about.license.body")}</p>
        <span className="ibf-about-dialog__notice">
          {langFormat("about.license.notice")}
        </span>
      </section>
    </div>
    <div className="bp3-dialog-footer">
      <div className="bp3-dialog-footer-actions">
        <Button intent="primary" onClick={onClose}>
          {langFormat("about.close")}
        </Button>
      </div>
    </div>
  </DialogWithChildren>
);

export default AboutDialog;
