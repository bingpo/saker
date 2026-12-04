---
name: saker-report
description: 从账本快照汇总漏洞与凭据类发现，合并重复项并保留来源。
---

# 报告体例

一次报告运行汇总 `snapshot.json` 里的结论。只使用本地报告材料，不做测试、不联网，原件保存在 `evidence/`。

优先依据事实所指的受影响对象、问题与证据判断是否重复。能够确定是同一问题时写成一个条目，保留每条来源事实。同名但影响对象或问题不同的条目，以及无法确定是否重复的条目，各自保留。已撤回的事实不在快照里。

## 一、产物

| 文件 | 内容 |
| --- | --- |
| `index.md` | 可交付的 Markdown 正文，每个条目一节 |
| `findings.json` | JSON 数组，每个条目一个对象，全部来源事实各引用一次 |

没有来源事实时，正文说明当前没有可收录的发现，`findings.json` 写 `[]`。

## 二、条目

- 描述已有证据支持的问题、受影响对象和影响。
- 概述账本里已记录的验证条件与观察结果，引用原始证据。缺少记录时如实说明。
- 按来源列出事实 ID、断言版本、相对证据链接与当前断言的核验记录。缺少核验记录时写「尚无核验记录」。

使用简体中文。正文与条目数据使用相同的结论和来源，不写等级，不推断攻击链，不生成命令、载荷或操作步骤，不抄录凭据值。原件出处 `refs` 可作为文字引用，证据链接使用 `evidence` 中的相对路径。

## 三、findings.json 字段

```json
{
  "fact": "f_a",
  "fact_claim_version": 1,
  "title": "条目标题",
  "description": "问题与影响",
  "reproduction": "已有验证记录摘要",
  "evidence": ["evidence/e_a-proof.txt"],
  "merged": [
    {
      "fact": "f_b",
      "fact_claim_version": 2,
      "evidence": ["evidence/e_b-proof.txt"]
    }
  ]
}
```

`fact` 和 `fact_claim_version` 原样复制来源的 `id` 和 `claim_version`。每条来源的 `evidence` 引用该来源的证据文件。有 `review` 时将其原样复制到该来源。单条来源的发现省略 `merged`。
