"""Lab addresses shared by initialization, relay, probes and HTTP worker."""
import ipaddress
import os

PREFIX = os.environ.get('LAB_NETWORK_PREFIX', '172.30.53')
NETWORK = ipaddress.ip_network(PREFIX + '.0/24', strict=True)
if str(NETWORK.network_address) != PREFIX + '.0' or not NETWORK.is_private:
    raise ValueError('LAB_NETWORK_PREFIX must be the first three octets of a private IPv4 /24')
ADDRESSES = {name: PREFIX + '.' + str(last) for name, last in {
    'authority':10, 'root':11, 'tld':12, 'tamper':20, 'secure':30,
    'plain':40, 'web-good':80, 'web-fake':90,
}.items()}
ZONES = {'root':'.', 'tld':'test.', 'authority':'demo.test.'}
