+++
date = '{{ .Date }}'
draft = true
title = '{{ replace .File.ContentBaseName "-" " " | title }}'
description = ''
# 第一项为主要开发方向；完整 ID 和板块归属见 data/directions.json
# 例如 autosar / mcal / embedded / os / can / diagnostics / cdd / cannm
directions = ["autosar"]
# 可选：basics / advanced / practice / bugs / reference
chapter = "basics"
+++
