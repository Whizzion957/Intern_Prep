import { Link, useLocation } from 'react-router-dom';
import { getTrack, withTrack } from '../utils/tracks';

export default function TrackLink({ to, ...props }) {
    const track = getTrack(useLocation());
    return <Link to={withTrack(to, track)} {...props} />;
}
