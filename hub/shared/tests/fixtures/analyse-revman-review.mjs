// Deliberately synthetic XML for archive and unsupported-schema regressions.
export function reviewXml(outcome = 'Events', study = 'a', extra = '') {
  return `<COCHRANE_REVIEW><COVER_SHEET><TITLE>${outcome} review</TITLE></COVER_SHEET>
    <ANALYSES_AND_DATA><COMPARISON NAME="A vs B">
      <DICH_OUTCOME NAME="${outcome}" EFFECT_MEASURE="RR">
        <DICH_DATA STUDY_ID="${study}" EVENTS_1="2" TOTAL_1="20" EVENTS_2="4" TOTAL_2="20"/>
        <DICH_DATA STUDY_ID="b" EVENTS_1="3" TOTAL_1="20" EVENTS_2="5" TOTAL_2="20"/>
      </DICH_OUTCOME>${extra}
    </COMPARISON></ANALYSES_AND_DATA></COCHRANE_REVIEW>`;
}
export const unknownOutcome = '<UNKNOWN_OUTCOME NAME="Unsupported"><UNKNOWN_DATA STUDY_ID="c" VALUE="9"/></UNKNOWN_OUTCOME>';
