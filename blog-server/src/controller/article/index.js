/*
 * @Description: 文章控制器
 * @Author: M
 * @Date: 2023-03-07 16:46:12
 * @LastEditTime: 2023-04-03 15:20:53
 */
const seq = require("../../db/seq");

const { deleteArticleTag } = require("../../service/article/articleTag");
const { createArticle, updateArticle, updateTop, deleteArticle, revertArticle, toggleArticlePublic, getArticleList, getArticleInfoByTitle, getArticleById, getArticleCoverById } = require("../../service/article/index");
const { createCategoryOrReturn, createArticleTagByArticleId } = require("./common");

const { result, ERRORCODE, throwError } = require("../../result/index");
const errorCode = ERRORCODE.ARTICLE;
const { UPLOADTYPE } = require("../../config/config.default");
const { deleteImgs } = require("../../utils/qiniuUpload");
const { deleteMinioImgs } = require("../../utils/minioUpload");
const { deleteOnlineImgs } = require("../utils/index");

class ArticleController {
  /**
   * 新增文章
   */
  async createArticle(ctx) {
    // 创建事务 方便回滚
    const t = await seq.transaction();
    try {
      const { tagList, category, ...articleRest } = ctx.request.body;
      // 若分类不存在 就先创建分类
      const { id, category_name } = category;
      articleRest.category_id = await createCategoryOrReturn(id, category_name);

      let newArticle, newArticleTagList;
      // 先创建文章 拿到文章的id
      newArticle = await createArticle(articleRest);

      // tag和标签进行关联
      newArticleTagList = await createArticleTagByArticleId(newArticle.id, tagList);

      ctx.body = result("新增文章成功", {
        article: newArticle,
        articleTagList: newArticleTagList,
      });
      await t.commit();
    } catch (err) {
      await t.rollback();
      console.error(err);
      return ctx.app.emit("error", throwError(errorCode, "新增文章失败"), ctx);
    }
  }

  /**
   * 根据id修改文章
   */
  async updateArticle(ctx) {
    const t = await seq.transaction();
    try {
      const { tagList, category, ...articleRest } = ctx.request.body;
      let oldCover = await getArticleCoverById(articleRest.id);
      // 服务器删除图片
      if (oldCover && oldCover != articleRest.article_cover) {
        if (UPLOADTYPE == "qiniu") {
          await deleteImgs([oldCover.split("/").pop()]);
        }
        if (UPLOADTYPE == "online") {
          await deleteOnlineImgs([oldCover.split("/").pop()]);
        }
        if (UPLOADTYPE == "minio") {
          await deleteMinioImgs([oldCover.split("/").pop()]);
        }
      }

      // 先删除这个文章与标签之前的关联
      await deleteArticleTag(articleRest.id);
      // 判断新的分类是新增的还是已经存在的 并且返回分类id
      articleRest.category_id = await createCategoryOrReturn(category.id, category.category_name);

      let newArticleTagList = await createArticleTagByArticleId(articleRest.id, tagList);

      let res = await updateArticle(articleRest);

      ctx.body = result("修改文章成功", {
        res,
        newArticleTagList,
      });
      t.commit();
    } catch (err) {
      await t.rollback();
      console.error(err);
      return ctx.app.emit("error", throwError(errorCode, "修改文章失败"), ctx);
    }
  }

  /**
   * 修改文章置顶状态
   */
  async updateTop(ctx) {
    try {
      const { id, is_top } = ctx.params;
      let res = await updateTop(id, is_top);

      ctx.body = result("修改文章置顶状态成功", res);
    } catch (err) {
      console.error(err);
      return ctx.app.emit("error", throwError(errorCode, "修改文章置顶状态失败"), ctx);
    }
  }

  /**
   * 删除文章 3状态下直接删除 其他状态回退
   * @memberof ArticleController
   */
  async deleteArticle(ctx) {
    try {
      const { id, status } = ctx.params;

      if (Number(status) === 3) {
        let oldCover = await getArticleCoverById(id);
        if (UPLOADTYPE == "qiniu") {
          // 七牛云删除图片
          oldCover && (await deleteImgs([oldCover.split("/").pop()]));
        }
        if (UPLOADTYPE == "online") {
          // 服务器删除图片
          oldCover && (await deleteOnlineImgs([oldCover.split("/").pop()]));
        }

        if (UPLOADTYPE == "minio") {
          oldCover && (await deleteMinioImgs([oldCover.split("/").pop()]));
        }
      }

      let res = await deleteArticle(id, status);
      ctx.body = result("删除文章成功", res);
    } catch (err) {
      console.error(err);
      return ctx.app.emit("error", throwError(errorCode, "删除文章失败"), ctx);
    }
  }

  /**
   * 恢复文章
   */
  async revertArticle(ctx) {
    try {
      const { id } = ctx.params;
      let res = await revertArticle(id);

      ctx.body = result("恢复文章成功", res);
    } catch (err) {
      console.error(err);
      return ctx.app.emit("error", throwError(errorCode, "恢复文章失败"), ctx);
    }
  }

  /**
   * 公开或隐藏文章
   */
  async toggleArticlePublic(ctx) {
    try {
      const { id, status } = ctx.params;
      let res = await toggleArticlePublic(id, status);

      let message = Number(status) === 1 ? "隐藏文章" : "公开文章";
      ctx.body = result(message + "成功", res);
    } catch (err) {
      console.error(err);
      return ctx.app.emit("error", throwError(errorCode, message + "失败"), ctx);
    }
  }

  /**
   * 条件分页获取文章
   */
  async getArticleList(ctx) {
    try {
      let res = await getArticleList(ctx.request.body);

      ctx.body = result("查询文章成功", res);
    } catch (err) {
      console.error(err);
      return ctx.app.emit("error", throwError(errorCode, "查询文章失败"), ctx);
    }
  }

  /**
   * 根据标题获取文章是否已经存在
   */
  async getArticleInfoByTitle(ctx) {
    try {
      const { id, article_title } = ctx.request.body;

      let res = await getArticleInfoByTitle({ id, article_title });
      ctx.body = result("文章查询结果", res);
    } catch (err) {
      console.error(err);
      return ctx.app.emit("error", throwError(errorCode, "根据标题查询文章失败"), ctx);
    }
  }

  /**
   * 根据id获取文章信息
   */
  async getArticleById(ctx) {
    try {
      const { id } = ctx.params;

      let res = await getArticleById(id);
      ctx.body = result("查询文章详情成功", res);
    } catch (err) {
      console.error(err);
      return ctx.app.emit("error", throwError(errorCode, "查询文章详情失败"), ctx);
    }
  }

}

module.exports = new ArticleController();
