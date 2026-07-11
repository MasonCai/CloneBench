import React from "react";
import Dropzone from "react-dropzone";
import classNames from "classnames";
import { langFormat } from "../../lang";
import "./DropHandler.css";

export default class DropHandler extends React.Component {
  handleDrop = files => {
    if (!files || !files.length) {
      return window.toastr.warning(langFormat("editor.drop.unrecognized"));
    }
    this.props.importSequenceFromFile(files[0]);
  };
  render() {
    const { children, style, className, disabled } = this.props;
    return (
      <Dropzone
        disabled={disabled}
        onClick={evt => evt.preventDefault()}
        multiple={false}
        accept={[
          ".gb",
          ".gbk",
          ".fasta",
          ".fa",
          ".geneious",
          ".gp",
          ".txt",
          ".dna",
          ".prot",
          ".ab1",
          ".json"
        ]}
        onDropRejected={() => {
          window.toastr.error(langFormat("editor.drop.error"));
        }}
        onDrop={this.handleDrop}
      >
        {({ getRootProps, isDragActive, isDragReject }) => (
          <div
            {...getRootProps()}
            {...{
              style,
              className: classNames(className, {
                isActive: isDragActive,
                isRejected: isDragReject
              })
            }}
          >
            <DraggingMessage />
            {children}
          </div>
        )}
      </Dropzone>
    );
  }
}
function DraggingMessage() {
  return (
    <div className="dropzone-dragging-message">
      {langFormat("editor.drop.message")}
    </div>
  );
}
