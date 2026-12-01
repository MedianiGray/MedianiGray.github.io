# 云端数据备份

这里存的是站点云端后端（腾讯云开发 `siteApi`）的定期导出，防止体验版环境出问题或到期时数据丢失。

## 备份内容

- `comments` 文章轻留言
- `likes` 文章点赞
- `community_posts` 社区帖子
- `community_replies` 社区回复
- `visits` 访问与计数（PV/UV）

**不包含**后台口令所在的 `site_config`，备份文件里没有任何口令或敏感字段。

## 怎么生成

在项目主目录运行：

```
python3 备份-云端数据.py
```

每次生成一个带时间戳的 `snapshot-*.json`，并刷新 `latest.json`。

## 怎么恢复

- 演练（只对比、不写数据）：`python3 恢复-云端数据.py`
- 真正写入：`python3 恢复-云端数据.py --apply`

恢复只补线上缺失的记录，已存在的一律跳过、不覆盖；也可在后面指定某个快照文件。
