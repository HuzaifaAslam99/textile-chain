import Link from "next/link";
import { StatusTag, ResultTag } from "./Tags";

export default function EntriesTable({ entries, statusOf, showReceiver = false }) {
  if (!entries.length) return <p className="muted">You haven't recorded any entries yet.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Batch</th><th>Grade</th><th className="num">Quantity (kg)</th><th className="num">GSM</th><th className="num">Defects</th>{showReceiver && <th>Sent to</th>}<th>Checks</th><th>Batch status</th></tr></thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.hash}>
              <td><Link href={`/batches/${e.batchId}`}>{e.batchId}</Link></td>
              <td>{e.grade}</td><td className="num">{e.quantityKg}</td><td className="num">{e.gsm ?? ""}</td><td className="num">{e.defectRate}%</td>
              {showReceiver && <td>{e.receiverId && e.passed ? <Link href={`/actors/${e.receiverId}`}>{e.receiverId}</Link> : <span className="muted">{e.receiverId ? "Not sent" : "None named"}</span>}</td>}
              <td><ResultTag passed={e.passed} /></td>
              <td><StatusTag status={statusOf[e.batchId]} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
