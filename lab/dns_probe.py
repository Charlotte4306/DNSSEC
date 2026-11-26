"""Query the lab authority directly; no system DNS fallback."""
from topology import ADDRESSES
import argparse
import json
import time
import dns.exception
import dns.flags
import dns.message
import dns.name
import dns.query
import dns.rcode
import dns.rdatatype

AUTHORITY = ADDRESSES["authority"]
SERVERS = {"root": ADDRESSES["root"], "tld": ADDRESSES["tld"], "authority": AUTHORITY, "tamper": ADDRESSES["tamper"], "secure": ADDRESSES["secure"], "plain": ADDRESSES["plain"]}
NAMES = ["www.demo.test", "control.demo.test", "not-present.demo.test"]
QUERY_NAMES = NAMES + ["demo.test", "test", "."]
TYPES = ["A", "AAAA", "DNSKEY", "DS", "RRSIG", "NS", "SOA", "NSEC"]


def probe(name="www.demo.test", rdtype="A", tcp=False, server="authority"):
    if server not in SERVERS: raise ValueError("Unknown lab server")
    if name not in QUERY_NAMES or rdtype not in TYPES:
        raise ValueError("Only documented lab names and DNS record types are allowed")
    result = {"server": SERVERS[server], "name": name, "type": rdtype,
              "transport": "TCP" if tcp else "UDP", "rcode": None,
              "ad": None, "aa": None, "answers": [], "raw": None, "error": None}
    start = time.monotonic()
    try:
        question = dns.message.make_query(dns.name.from_text(name), rdtype, want_dnssec=True)
        if tcp:
            response = dns.query.tcp(question, SERVERS[server], timeout=3)
        else:
            response, used_tcp = dns.query.udp_with_fallback(question, SERVERS[server], timeout=3)
            if used_tcp: result["transport"] = "TCP (UDP fallback)"
        result.update(rcode=dns.rcode.to_text(response.rcode()),
                      ad=bool(response.flags & dns.flags.AD),
                      aa=bool(response.flags & dns.flags.AA), raw=response.to_text())
        # Keep the queried owner's requested RRset; do not mix glue or signatures into answers.
        owner = dns.name.from_text(name)
        result["answers"] = [item.to_text() for rrset in response.answer
            if rrset.name == owner and rrset.rdtype == dns.rdatatype.from_text(rdtype) for item in rrset]
    except (dns.exception.DNSException, OSError, EOFError) as error:
        result["error"] = str(error)
    result["elapsed_ms"] = round((time.monotonic() - start) * 1000, 2)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", choices=QUERY_NAMES, default=NAMES[0])
    parser.add_argument("--type", choices=TYPES, default="A")
    parser.add_argument("--tcp", action="store_true")
    parser.add_argument("--server", choices=list(SERVERS), default="authority")
    args = parser.parse_args()
    result = probe(args.name, args.type, args.tcp, args.server)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(1 if result["error"] else 0)
