import { Link, useLocation } from 'react-router-dom';
import TrackSwitch from './TrackSwitch';
import { TRACKS, trackDestination } from '../utils/tracks';
import './QuestionPosting.css';

export default function QuestionDestination({ track }) {
    const location = useLocation();
    const other = track === 'internship' ? 'placement' : 'internship';
    return (
        <div className="posting-destination" data-track={track}>
            {track ? (
                <>
                    <span aria-live="polite">Posting to <strong>{TRACKS[track].label}</strong></span>
                    <Link to={trackDestination(location, other)} replace preventScrollReset>
                        Switch to {TRACKS[other].label}
                    </Link>
                </>
            ) : (
                <>
                    <strong>Choose where to post this question</strong>
                    <TrackSwitch />
                </>
            )}
        </div>
    );
}
