export function applyCircuit(cluster, accountKey) {
  if (cluster.banned) {
    if (!cluster.limitedAccounts.includes(accountKey)) cluster.limitedAccounts.push(accountKey);
    return "cluster_ban";
  }

  if (!cluster.spamAccounts.includes(accountKey)) cluster.spamAccounts.push(accountKey);
  if (cluster.spamAccounts.length >= 6) {
    cluster.banned = true;
  } else if (!cluster.limitedAccounts.includes(accountKey)) {
    cluster.limitedAccounts.push(accountKey);
  }
  return cluster.banned ? "cluster_ban" : "limit";
}
