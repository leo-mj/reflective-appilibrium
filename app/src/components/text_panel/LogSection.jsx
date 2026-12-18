/**
 * @fileoverview Round log section for TextTab.
 * @module components/text_panel/LogSection
 */

import { C } from "../../constants/colors.js";
import { CARD_STYLE } from "../../constants/textTabStyles.js";
import { SectionHeader, Highlight } from "./TextTabCards.jsx";
import { logDetails } from "../../utils/stateUtils.js";

/**
 * @param {Object}    props
 * @param {Array}     props.log        - state.log entries.
 * @param {React.Ref} props.sectionRef
 * @param {boolean}   props.isCollapsed
 * @param {function}  props.onToggle
 * @param {string}    props.search
 */
export function LogSection({ log, sectionRef, isCollapsed, onToggle, search }) {
  return (
    <div ref={sectionRef}>
      <SectionHeader title="Log" collapsed={isCollapsed} onToggle={onToggle} />
      {!isCollapsed &&
        log.map((l) => {
          const details = logDetails(l);
          return (
            <div key={l.round} style={CARD_STYLE}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: "bold",
                  color: C.text,
                  marginBottom: 3,
                }}
              >
                Step {l.round}
              </div>
              <div style={{ fontSize: 11, color: C.dim, lineHeight: 1.5 }}>
                <Highlight text={l.changes} query={search} />
              </div>
              {details && (
                <div
                  style={{
                    fontSize: 11,
                    color: C.dim,
                    lineHeight: 1.5,
                    marginTop: 3,
                    fontStyle: "italic",
                  }}
                >
                  <Highlight text={details} query={search} />
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}
