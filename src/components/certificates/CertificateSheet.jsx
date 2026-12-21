import React from 'react';
import { DocumentHeader } from '../print/DocumentHeader';
import { layoutCertificate } from '../../lib/certificates';

const pieces = (list) => list.map((p, i) => (p.value !== undefined ? <strong key={i}>{p.value}</strong> : <React.Fragment key={i}>{p.text}</React.Fragment>));

/** One certificate exactly as it will print, on the paper the school chose. */
export default function CertificateSheet({ settings, type, vars, branding, serial = '' }) {
  const own = settings.paper === 'letterhead';
  const scanned = settings.paper === 'image' && settings.background;
  return (
    <div className={`certificate ${own ? '' : 'certificate-paper'}`}>
      {scanned && <img className="certificate-bg" src={settings.background} alt="" />}
      <div className="certificate-text" style={own ? undefined : { paddingTop: `${settings.topSpace}mm` }}>
        {own ? (
          <DocumentHeader branding={branding} title={type.title} meta={[['Certificate no', serial], ['Date', vars.date]]} />
        ) : (
          <>
            <h2 className="certificate-title">{type.title}</h2>
            <div className="certificate-meta">
              <span>{serial && `No: ${serial}`}</span>
              <span>Date: {vars.date}</span>
            </div>
          </>
        )}
        {layoutCertificate(type.body, vars).map((block, i) => (
          block.rows ? (
            <table className="doc-table cert-table" key={i}>
              <tbody>
                {block.rows.map(([label, value], r) => <tr key={r}><th>{pieces(label)}</th><td>{pieces(value)}</td></tr>)}
              </tbody>
            </table>
          ) : <p key={i}>{pieces(block.pieces)}</p>
        ))}
        <div className="certificate-signs">
          {String(type.signatures || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => <div key={s} className="doc-signature">{s}</div>)}
        </div>
      </div>
    </div>
  );
}
