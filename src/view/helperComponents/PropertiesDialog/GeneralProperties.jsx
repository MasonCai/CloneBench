import React from "react";
import { InputField, BPSelect, TextareaField } from "@teselagen/ui";
import { reduxForm } from "redux-form";
import withEditorProps from "../../withEditorProps";
import { compose } from "recompose";
import { handleReadOnlyChange } from "../../ToolBar/editTool";
import { langFormat } from "@/lang";

class GeneralProperties extends React.Component {
  updateSeqDesc = val => {
    return this.props.sequenceDescriptionUpdate(val);
  };
  render() {
    const {
      readOnly,
      showReadOnly = true,
      updateCircular,
      isProtein,
      disableSetReadOnly,
      updateAvailability,
      sequenceData,
      onSave,
      showAvailability,
      sequenceNameUpdate
    } = this.props;
    const {
      description,
      name,
      isOligo,
      isRna,
      sequence = "",
      proteinSequence = "",
      circular,
      materiallyAvailable
    } = sequenceData || {};
    return (
      <React.Fragment>
        <div className="ve-flex-row">
          <div className="ve-column-left bp3-label">{langFormat('10169')}</div>{" "}
          <div className="ve-column-right">
            <InputField
              disabled={readOnly}
              onFieldSubmit={val => {
                sequenceNameUpdate(val);
              }}
              name="name"
              enableReinitialize
              defaultValue={name}
            />{" "}
          </div>
        </div>
        {!isProtein && !isOligo && !isRna && (
          <div className="ve-flex-row circularLinearSelect">
            <div className="ve-column-left bp3-label">{langFormat('10069')}/{langFormat('10070')}</div>{" "}
            <div className="ve-column-right">
              {" "}
              <BPSelect
                disabled={readOnly}
                onChange={val => {
                  updateCircular(val === "circular");
                }}
                value={circular ? "circular" : "linear"}
                options={[
                  { label: langFormat('10069'), value: "circular" },
                  { label: langFormat('10070'), value: "linear" }
                ]}
              />
            </div>
          </div>
        )}

        {showAvailability && (
          <div className="ve-flex-row">
            <div className="ve-column-left bp3-label">
              {langFormat('10547')}
            </div>{" "}
            <div className="ve-column-right">
              {" "}
              <BPSelect
                disabled={readOnly}
                onChange={val => {
                  updateAvailability(val === "available");
                }}
                value={materiallyAvailable ? "available" : "unavailable"}
                options={[
                  { label: langFormat('10534'), value: "available" },
                  { label: langFormat('10535'), value: "unavailable" }
                ]}
              />
            </div>
          </div>
        )}
        <div className="ve-flex-row">
          <div className="ve-column-left bp3-label">{langFormat('10203')}</div>{" "}
          <div className="ve-column-right">
            {" "}
            {isProtein ? proteinSequence.length : sequence.length}
          </div>
        </div>
        {showReadOnly && (
          <div className="ve-flex-row">
            <div className="ve-column-left bp3-label">{langFormat('10548')}</div>{" "}
            <div className="ve-column-right">
              {" "}
              <BPSelect
                className={"veReadOnlySelect"}
                disabled={!onSave || disableSetReadOnly}
                onChange={val =>
                  handleReadOnlyChange(val === "readOnly", this.props)
                }
                value={readOnly ? "readOnly" : "editable"}
                options={[
                  { label: langFormat('10036'), value: "readOnly" },
                  { label: langFormat('10028'), value: "editable" }
                ]}
              />
            </div>
          </div>
        )}
        <div>{langFormat('10549')}</div>
        <TextareaField
          clickToEdit
          name="description"
          onFieldSubmit={this.updateSeqDesc}
          defaultValue={description}
          disabled={readOnly}
        />
      </React.Fragment>
    );
  }
}

export default compose(
  withEditorProps,
  reduxForm({
    form: "GeneralProperties"
  })
)(GeneralProperties);
