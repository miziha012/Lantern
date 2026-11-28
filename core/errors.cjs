const MESSAGES = {
  EXDEV: '文件未能保存到接收磁盘，请更新接收方 Lantern 后重试。',
  ENOSPC: '目标磁盘空间不足，请清理空间或更换接收目录后重试。',
  EACCES: '没有权限访问文件或目录，请检查访问权限后重试。',
  EPERM: '文件暂时无法访问，请关闭占用它的程序，并检查目录权限。',
  ENOENT: '文件或目录已被移动或删除，请重新选择后重试。',
  EBUSY: '文件正被其他程序使用，请关闭该程序后重试。',
  EEXIST: '目标位置已有同名文件，请更换文件名后重试。',
  ENAMETOOLONG: '文件名或路径过长，请缩短文件名或接收目录后重试。',
  ECONNREFUSED: '无法连接对方，对方可能刚重启 Lantern（端口已变更）或未运行，请先点击“刷新连接”后重试。',
  ECONNRESET: '连接已中断，请确认对方仍在线且网络稳定后重试。',
  EPIPE: '传输通道已断开，请确认对方仍在线后重试。',
  ETIMEDOUT: '连接对方超时，可能是对方防火墙拦截了入站连接，或对方重启后端口未同步。',
  EHOSTUNREACH: '无法到达对方设备，请确认两台设备在同一局域网且未开启网络隔离。',
  ENETUNREACH: '当前网络不可用，请检查网络连接后重试。',
  EIO: '磁盘读写失败，请检查磁盘状态或更换接收目录后重试。',
  EROFS: '目标位置不允许写入，请更换接收目录后重试。'
};

function extractCode(error, message) {
  return (
    error?.code ||
    message.match(/\b(EXDEV|ENOSPC|EACCES|EPERM|ENOENT|EBUSY|EEXIST|ENAMETOOLONG|ECONNREFUSED|ECONNRESET|EPIPE|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EIO|EROFS)\b/)?.[1] ||
    ''
  );
}

function cleanRawMessage(error) {
  let message = typeof error === 'string' ? error : error?.message || '';
  return message
    .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '')
    .replace(/^Error:\s*/, '')
    .trim();
}

function describeSendError(error, peer) {
  const message = cleanRawMessage(error);
  const code = extractCode(error, message);
  const target = peer?.host && peer?.port ? `${peer.host}:${peer.port}` : '';
  const where = target ? `（目标 ${target}）` : '';

  if (code === 'ETIMEDOUT' || /连接超时|timed?\s*out/i.test(message)) {
    return `连接超时${where}：对方防火墙可能拦截了入站连接，或对方重启 Lantern 后端口已变更。请先点击“刷新连接”，若仍超时请检查对方 Windows 防火墙或路由器 AP 隔离。`;
  }
  if (code === 'ECONNREFUSED') {
    return `连接被拒绝${where}：对方可能重启了 Lantern 导致端口变化，或未启动 Lantern。请点击“刷新连接”同步最新端口后再重试。`;
  }
  if (code === 'ECONNRESET' || code === 'EPIPE') {
    return `连接在传输途中中断${where}：网络波动或对方退出了 Lantern，请确认对方在线后重试。`;
  }
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') {
    return `无法到达对方网络${where}：两台设备可能不在同一网段，或其中一台切换了 Wi-Fi / VPN 网卡。`;
  }
  if (/未配对|解除信任/.test(message)) {
    return '对方已解除配对或重置了信任记录，请在“设置 → 连接与信任”中移除该设备后重新配对。';
  }
  if (/证书发生变化/.test(message)) {
    return '对方设备证书已变化（可能重装或清空了数据），请重新配对后再发送。';
  }
  return userMessage(error);
}

function userMessage(error) {
  const message = cleanRawMessage(error);
  const code = extractCode(error, message);
  if (MESSAGES[code]) return MESSAGES[code];
  if (
    /[A-Za-z]:[\\/]|\bat\s+.+:\d+|net::ERR_|\b(?:TypeError|SyntaxError|ReferenceError|ERR_[A-Z_]+)\b|\b(?:syscall|errno|rename|unlink|copyfile)\b/i.test(
      message
    )
  ) {
    return '操作未完成，请重试。若仍然失败，请反馈问题。';
  }
  if (/[\u3400-\u9fff]/.test(message) && message.length <= 800) return message;
  return '操作未完成，请重试。若仍然失败，请反馈问题。';
}

module.exports = { userMessage, describeSendError };
