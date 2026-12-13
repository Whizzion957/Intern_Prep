import { Link, useLocation } from 'react-router-dom';
import { getTrack, TRACKS, trackDestination } from '../utils/tracks';
import './TrackSwitch.css';

export default function TrackSwitch({ onClick }) {
    const location = useLocation();
    const activeTrack = getTrack(location);

    return (
        <div className="track-switch" role="group" aria-label="Preparation track">
            {Object.entries(TRACKS).map(([track, { label }]) => (
                <Link
                    key={track}
                    to={trackDestination(location, track)}
                    aria-current={activeTrack === track ? 'page' : undefined}
                    onClick={onClick}
                    replace={Boolean(activeTrack)}
                    preventScrollReset
                >
                    {label}
                </Link>
            ))}
        </div>
    );
}
