const QUESTION_TRACKS = ['internship', 'placement'];
const isQuestionTrack = (track) => QUESTION_TRACKS.includes(track);
const TRACK_REQUIRED = 'Choose Internships or Placements for this question.';

module.exports = { QUESTION_TRACKS, isQuestionTrack, TRACK_REQUIRED };
