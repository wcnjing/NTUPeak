import type { AttemptView, FieldName } from '@ntupeak/shared';
import { StaffImage } from './StaffImage.tsx';
import { FIELD_LABELS } from './fieldLabels.ts';

export function AttemptCard({ attempt }: { attempt: AttemptView }) {
  const q = attempt.quality;
  const entries = Object.entries(attempt.fields) as [FieldName, NonNullable<AttemptView['fields'][FieldName]>][];
  return (
    <div className="attempt">
      <StaffImage url={attempt.imageUrl} alt={`${attempt.side[0]!.toUpperCase()}${attempt.side.slice(1)} attempt ${attempt.attemptNo}`} />
      <div>
        <h4>Attempt {attempt.attemptNo}</h4>
        <p className="metrics">
          Brightness {q.luminance.toFixed(0)} · Glare {(q.glareRatio * 100).toFixed(0)}% · Sharpness {q.blurVariance.toFixed(0)} · Card in frame {q.cardInFrame ? 'yes' : 'no'}
        </p>
        {entries.length === 0 ? <p className="sub">No fields read.</p> : (
          <table>
            <tbody>
              {entries.map(([name, fld]) => (
                <tr key={name}>
                  <th>{FIELD_LABELS[name]}</th>
                  <td>{fld.value ?? '—'}</td>
                  <td className="conf">{fld.confidence.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
