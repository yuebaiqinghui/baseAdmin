/*
 * @Description:文章标签关联表
 * @Author: M
 * @Date: 2023-03-07 16:37:28
 * @LastEditTime: 2023-04-20 21:05:11
 */

const Article = require("../../model/article/article");
const { deleteArticleTag, getArticleIdListByTagId, getTagListByArticleId } = require("./articleTag");
const { getCategoryNameById } = require("../category/index");
const { getAuthorNameById } = require("../user/index");
const { Op } = require("sequelize");

// const Photo = require('../../model/photo/photo')
// const PhotoAlbum = require('../../model/photo/photoAlbum')
// const TalkPhoto = require('../../model/talk/talkPhoto')
// const User = require('../../model/user/user')
// const Message = require('../../model/message/message')
// const Header = require('../../model/header/header')
// const Config = require('../../model/config/config')
// const Comment = require('../../model/comment/comment')

class ArticleService {
  // 批量替换url
  async updateUrl() {
    let res = await Article.findAll();
    res.forEach(async (v) => {
      v.dataValues.article_cover = v.dataValues.article_cover.replace("http://img.mrzym.top/", "http://mrzym.top/online/");
      await Article.update(v.dataValues, {
        where: {
          id: v.dataValues.id,
        },
      });
    });
  }

  /**
   * 新增文章
   * @param {*} article
   * @returns article
   */
  async createArticle(article) {
    let res;
    try {
      // 判断当前分类是否存在，若是存在，则会有分类id
      let date = new Date(); // model 里 屏蔽了创建时间和修改时间的自动修改 在这里需要手动创建
      res = await Article.create({ createdAt: date, updatedAt: date, ...article });
    } catch (err) {
      console.error(err);
    }
    return res ? res.dataValues : null;
  }

  /**
   * 修改文章信息
   * @param { article } article
   * @returns Boolean
   */
  async updateArticle(article) {
    let res;
    try {
      // 修改了文章信息 手动更新文章
      article.updatedAt = new Date();
      res = await Article.update(article, {
        where: {
          id: article.id,
        },
      });
    } catch (err) {
      console.error(err);
    }
    return res[0] > 0 ? true : false;
  }

  /**
   * 修改文章置顶信息
   * @param {*} id
   * @param {*} is_top
   * @returns boolean
   */
  async updateTop(id, is_top) {
    let res = await Article.update(
      {
        is_top,
      },
      {
        where: {
          id,
        },
      }
    );
    return res[0] > 0 ? true : false;
  }

  /**
   * 删除文章
   * @param {*} id 文章id
   * @param {*} status 文章状态 3 永久删除 1 2 回收站
   */
  async deleteArticle(id, status) {
    let res;
    if (Number(status) !== 3) {
      res = await Article.update(
        {
          status: 3,
        },
        {
          where: {
            id,
          },
        }
      );
    } else {
      res = await Article.destroy({
        where: {
          id,
        },
      });
      // 删除和标签的关联
      await deleteArticleTag(id);
    }

    if (Number(status) === 3) {
      res = res > 0 ? true : false;
    } else {
      res = res[0] > 0 ? true : false;
    }
    return res;
  }

  /**
   * 恢复文章
   * @param {*} id 文章id
   */
  async revertArticle(id) {
    let res = await Article.update(
      {
        status: 1,
      },
      {
        where: {
          id,
        },
      }
    );

    return res[0] > 0 ? true : false;
  }

  /**
   * 公开或隐藏文章
   * @param {*} id 文章id
   * @param {*} status  文章状态
   * @returns
   */
  async toggleArticlePublic(id, status) {
    status = Number(status) === 2 ? 1 : 2;
    let res = await Article.update(
      {
        status,
      },
      {
        where: {
          id,
        },
      }
    );

    return res[0] > 0 ? true : false;
  }

  /**
   * 根据文章标题获取文章信息 校验是否可以新增或编辑文章
   * @param {*} article_title
   */
  async getArticleInfoByTitle({ id, article_title }) {
    let res = await Article.findOne({
      attributes: ["id"],
      where: {
        article_title,
      },
    });
    if (res) {
      if (id) {
        res = res.dataValues.id != id ? true : false;
      } else {
        res = true;
      }
    } else {
      res = false;
    }

    return res;
  }

  /**
   * 条件分页查询文章列表
   * @param {*} param 分页参数
   */
  async getArticleList(param) {
    // 当前页 分页大小       文章标题      是否置顶  状态    标签id   分类id       创建时间
    const { current, size, article_title, is_top, status, tag_id, category_id, create_time } = param;
    const offset = (current - 1) * size;
    const limit = size * 1;

    const whereOpt = {};
    let articleIdList = [];

    article_title &&
      Object.assign(whereOpt, {
        article_title: {
          [Op.like]: `%${article_title}%`,
        },
      });
    create_time &&
      Object.assign(whereOpt, {
        createdAt: {
          [Op.between]: create_time,
        },
      });
    is_top && Object.assign(whereOpt, { is_top });
    status && Object.assign(whereOpt, { status });
    !status && Object.assign(whereOpt, { status: [1, 2] });
    category_id && Object.assign(whereOpt, { category_id });
    // 根据标签id查文章
    if (tag_id) {
      articleIdList = await getArticleIdListByTagId(tag_id);
      articleIdList &&
        articleIdList.length &&
        Object.assign(whereOpt, {
          id: articleIdList,
        });
    }

    // 获取文章列表
    const { count, rows } = await Article.findAndCountAll({
      offset,
      limit,
      where: whereOpt,
      attributes: { exclude: ["article_content", "origin_url"] },
      order: [["createdAt", "DESC"]],
    });

    // 根据文章id获取文章各自的标签名称列表 和 分类名称
    let promiseList = [];
    promiseList = rows.map(async (v) => {
      let obj = {
        categoryName: await getCategoryNameById(v.dataValues.category_id),
        tagList: await getTagListByArticleId(v.dataValues.id),
      };

      return obj;
    });

    await Promise.all(promiseList).then((res) => {
      if (res.length) {
        rows.forEach((v, i) => {
          v.dataValues.categoryName = res[i].categoryName;
          v.dataValues.tagNameList = res[i].tagList.tagNameList;
        });
      }
    });

    return {
      current,
      size,
      list: rows,
      total: count,
    };
  }

  /**
   * 根据文章id获取文章详细信息
   * @param {*} id 文章id
   */
  async getArticleById(id) {
    let article = await Article.findByPk(id);
    if (article) {
      await article.increment("view_times", { by: 1 });
    }
    // 获取标签列表
    const { tagIdList, tagNameList } = await getTagListByArticleId(id);
    // 获取分类名称
    const categoryName = await getCategoryNameById(article.category_id);
    // 获取文章作者昵称
    const authorName = await getAuthorNameById(article.author_id);

    if (article) {
      Object.assign(article.dataValues, { tagIdList, tagNameList, authorName, categoryName });
    }

    return article;
  }

  /**
   *  获取文章总数
   */
  async getArticleCount() {
    let res = await Article.count({
      where: {
        status: 1,
      },
    });
    return res;
  }

  /**
   * 根据文章获取文章封面
   * @param {*} id
   */
  async getArticleCoverById(id) {
    let res = await Article.findByPk(id);
    return res.article_cover;
  }
}

module.exports = new ArticleService();
